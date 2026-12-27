-- Add-only phase. Legacy tables, policies, triggers and password RPCs are not changed
-- until the owner explicitly invokes cutover for one app in a later transaction.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='60s';
SET LOCAL search_path=pg_catalog, pg_temp;

CREATE SCHEMA moony84_private;
REVOKE ALL ON SCHEMA moony84_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE moony84_private.bridges(
  scope text PRIMARY KEY CHECK(scope IN ('live','qa')),
  digest bytea UNIQUE NOT NULL CHECK(octet_length(digest)=32),
  enabled boolean NOT NULL DEFAULT false
);
CREATE TABLE moony84_private.qa_permits(
  uid_hash bytea PRIMARY KEY CHECK(octet_length(uid_hash)=32), expires_at timestamptz NOT NULL
);
CREATE TABLE moony84_private.profiles(
  scope text NOT NULL REFERENCES moony84_private.bridges(scope),
  uid uuid NOT NULL,
  nickname text NOT NULL CHECK(char_length(nickname) BETWEEN 1 AND 20),
  revision integer NOT NULL CHECK(revision>0),
  PRIMARY KEY(scope,uid)
);
CREATE TABLE moony84_private.routes(
  scope text CHECK(scope IN ('live','qa')),
  app text CHECK(app IN ('sgt','kpop')),
  phase text NOT NULL CHECK(phase IN ('legacy','recovery','member')),
  next_id bigint NOT NULL DEFAULT 1 CHECK(next_id>0),
  PRIMARY KEY(scope,app),
  CHECK(scope='live' OR phase<>'legacy')
);
INSERT INTO moony84_private.routes(scope,app,phase) VALUES
  ('live','sgt','legacy'),('live','kpop','legacy'),('qa','sgt','recovery'),('qa','kpop','recovery');

-- No reference to the old tables or their sequences. Imported rows never acquire an owner.
CREATE TABLE moony84_private.comments(
  scope text NOT NULL, app text NOT NULL,
  id bigint NOT NULL CHECK(id>0 AND (app<>'sgt' OR id<=2147483647)),
  parent_id bigint,
  created_at timestamptz, updated_at timestamptz, deleted_at timestamptz,
  nickname text NOT NULL, content text NOT NULL, face_type text,
  owner_id uuid, imported boolean NOT NULL DEFAULT false,
  PRIMARY KEY(scope,app,id),
  FOREIGN KEY(scope,app) REFERENCES moony84_private.routes(scope,app),
  FOREIGN KEY(scope,app,parent_id) REFERENCES moony84_private.comments(scope,app,id) ON DELETE RESTRICT,
  CHECK(parent_id IS DISTINCT FROM id),
  CHECK((imported AND owner_id IS NULL) OR (NOT imported AND (owner_id IS NOT NULL OR deleted_at IS NOT NULL)))
);
CREATE INDEX roots84 ON moony84_private.comments(scope,app,created_at DESC,id DESC) WHERE parent_id IS NULL;
CREATE INDEX replies84 ON moony84_private.comments(scope,app,parent_id,created_at,id);
-- Retain a one-way request fingerprint to prevent replay after an edit or deletion.
CREATE TABLE moony84_private.receipts(
  scope text NOT NULL, app text NOT NULL, uid uuid NOT NULL, submission uuid NOT NULL,
  signature bytea NOT NULL, comment_id bigint NOT NULL,
  PRIMARY KEY(scope,app,uid,submission),
  FOREIGN KEY(scope,app) REFERENCES moony84_private.routes(scope,app)
);

CREATE FUNCTION moony84_private.authorize(allow_guest boolean)
RETURNS TABLE(space text, actor uuid) LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  hdr text := nullif(current_setting('request.headers',true),'')::jsonb->>'x-moony-bridge';
  claims jsonb := auth.jwt();
  caller text := current_setting('role',true);
BEGIN
  IF hdr IS NULL OR length(hdr) NOT BETWEEN 32 AND 512 THEN RAISE insufficient_privilege; END IF;
  SELECT b.scope INTO space FROM moony84_private.bridges b
    WHERE b.enabled AND b.digest=sha256(convert_to(hdr,'UTF8')) FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  IF caller='anon' AND allow_guest AND space='live' THEN
    actor:=NULL; RETURN NEXT; RETURN;
  END IF;
  IF caller IS DISTINCT FROM 'authenticated' OR claims->>'role' IS DISTINCT FROM 'authenticated'
     OR (claims->>'exp')::bigint IS NULL OR (claims->>'exp')::bigint<=extract(epoch FROM clock_timestamp())
     OR nullif(claims->>'session_id','') IS NULL THEN RAISE insufficient_privilege; END IF;
  actor:=auth.uid();
  IF actor IS NULL OR actor IS DISTINCT FROM (claims->>'sub')::uuid THEN RAISE insufficient_privilege; END IF;
  IF space='qa' THEN
    PERFORM 1 FROM moony84_private.qa_permits
      WHERE uid_hash=sha256(convert_to(actor::text,'UTF8')) AND expires_at>clock_timestamp() FOR SHARE;
    IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  END IF;
  PERFORM 1 FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id
    WHERE u.id=actor AND s.id=(claims->>'session_id')::uuid
      AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL AND NOT coalesce(u.is_anonymous,false)
      AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp())
      AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) FOR SHARE OF u,s;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  RETURN NEXT;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RAISE insufficient_privilege;
END;
$$;

CREATE FUNCTION moony84_private.clean_text(v text) RETURNS text LANGUAGE sql IMMUTABLE STRICT
SET search_path=pg_catalog,pg_temp AS $$
  SELECT btrim(v, E' \t\r\n\f\013' || U&'\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000\feff')
$$;

CREATE FUNCTION public.moony48_profile_open(p_input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a record; nick text; rev integer;
BEGIN
  SELECT * INTO STRICT a FROM moony84_private.authorize(false);
  IF p_input IS DISTINCT FROM '{}'::jsonb THEN RAISE invalid_parameter_value; END IF;
  SELECT nickname,revision INTO nick,rev FROM moony84_private.profiles WHERE scope=a.space AND uid=a.actor;
  RETURN jsonb_build_object('nickname',nick,'revision',coalesce(rev,0));
END;
$$;

CREATE FUNCTION public.moony48_profile_save(p_input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a record; nick text:=p_input->>'nickname'; rev integer;
BEGIN
  SELECT * INTO STRICT a FROM moony84_private.authorize(false);
  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR p_input-ARRAY['nickname','revision']<>'{}'::jsonb
    OR jsonb_typeof(p_input->'nickname') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_input->'revision') IS DISTINCT FROM 'number'
    OR p_input->>'revision' !~ '^(0|[1-9][0-9]{0,9})$'
    OR nick COLLATE "C" ~ U&'[<>\0001-\001f\007f-\009f\2028-\202e\2066-\2069]'
    THEN RAISE invalid_parameter_value; END IF;
  nick:=moony84_private.clean_text(nick);
  -- UTF8 input has no surrogates. Reject format-only nicknames after removing whitespace.
  IF char_length(nick) NOT BETWEEN 1 AND 20 OR
    moony84_private.clean_text(regexp_replace(nick COLLATE "C",
    U&'[\00ad\0600-\0605\061c\06dd\070f\0890\0891\08e2\180e\200b-\200f\2060-\2064\206a-\206f\feff\fff9-\fffb\+0110bd\+0110cd\+013430-\+01343f\+01bca0-\+01bca3\+01d173-\+01d17a\+0e0001\+0e0020-\+0e007f]','','g'))=''
    THEN RAISE invalid_parameter_value; END IF;
  rev:=(p_input->>'revision')::integer;
  IF rev=0 THEN
    INSERT INTO moony84_private.profiles VALUES(a.space,a.actor,nick,1) ON CONFLICT DO NOTHING;
  ELSE
    UPDATE moony84_private.profiles SET nickname=nick,revision=revision+1
      WHERE scope=a.space AND uid=a.actor AND revision=rev;
  END IF;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT409' USING MESSAGE='Profile revision changed'; END IF;
  RETURN jsonb_build_object('nickname',nick,'revision',rev+1);
EXCEPTION WHEN numeric_value_out_of_range THEN RAISE invalid_parameter_value;
END;
$$;

CREATE FUNCTION moony84_private.parse_id(app_name text,v jsonb) RETURNS bigint
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE n bigint;
BEGIN
  IF jsonb_typeof(v) IS DISTINCT FROM (CASE WHEN app_name='sgt' THEN 'number' ELSE 'string' END)
    OR (v#>>'{}') !~ '^[1-9][0-9]{0,18}$' THEN RAISE invalid_parameter_value; END IF;
  n:=(v#>>'{}')::bigint;
  IF app_name='sgt' AND n>2147483647 THEN RAISE invalid_parameter_value; END IF;
  RETURN n;
EXCEPTION WHEN numeric_value_out_of_range THEN RAISE invalid_parameter_value;
END;
$$;

-- One statement snapshot for anchor lookup, paging, parent resolution and visible rows.
CREATE FUNCTION moony84_private.list_comments(app_name text,v jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  a record; anchor bigint; requested integer; answer jsonb;
BEGIN
  SELECT * INTO STRICT a FROM moony84_private.authorize(true);
  IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR v-ARRAY['page','anchor']<>'{}'::jsonb
    OR (v?'page' AND (jsonb_typeof(v->'page')<>'number' OR v->>'page' !~ '^[1-9][0-9]{0,8}$'))
    THEN RAISE invalid_parameter_value; END IF;
  IF v?'anchor' THEN anchor:=moony84_private.parse_id(app_name,v->'anchor'); END IF;
  requested:=coalesce((v->>'page')::integer,1);
  PERFORM 1 FROM moony84_private.routes WHERE scope=a.space AND app=app_name AND phase IN ('member','recovery');
  IF NOT FOUND THEN RAISE object_not_in_prerequisite_state; END IF;
  WITH RECURSIVE
  ancestors AS (
    SELECT id,parent_id FROM moony84_private.comments WHERE scope=a.space AND app=app_name AND id=anchor
    UNION ALL
    SELECT c.id,c.parent_id FROM moony84_private.comments c JOIN ancestors n ON c.id=n.parent_id
      WHERE c.scope=a.space AND c.app=app_name
  ), roots AS (
    SELECT id,row_number() OVER (ORDER BY created_at DESC,id DESC) AS pos
    FROM moony84_private.comments WHERE scope=a.space AND app=app_name AND parent_id IS NULL
  ), paging AS (
    SELECT count(*) AS total, least(greatest(1,(count(*)+9)/10),coalesce(
        (max(pos) FILTER (WHERE id IN (SELECT id FROM ancestors))-1)/10+1,requested)) AS page FROM roots
  ), thread AS (
    SELECT c.*,c.id root_id,r.pos FROM roots r JOIN moony84_private.comments c ON c.id=r.id
      CROSS JOIN paging p WHERE c.scope=a.space AND c.app=app_name AND r.pos BETWEEN (p.page-1)*10+1 AND p.page*10
    UNION ALL
    SELECT c.*,t.root_id,t.pos FROM moony84_private.comments c JOIN thread t ON c.parent_id=t.id
      WHERE c.scope=a.space AND c.app=app_name
  ), projection AS (
    SELECT id,pos,parent_id,created_at,
    jsonb_build_object('nickname',nickname,'content',content,'created_at',created_at,'face_type',face_type,
        'mine',coalesce(owner_id=a.actor AND deleted_at IS NULL,false)) ||
    CASE WHEN app_name='sgt' THEN
      jsonb_build_object('id',id,'root_id',root_id,'parent_id',parent_id,'deleted_at',deleted_at)
    ELSE jsonb_build_object('id',id::text,'parent_id',parent_id::text,'deleted',deleted_at IS NOT NULL) END AS item
    FROM thread
  )
  SELECT CASE WHEN app_name='sgt' THEN
      jsonb_build_object('page',page,'count',total,
        'comments',coalesce((SELECT jsonb_agg(item ORDER BY pos) FROM projection WHERE parent_id IS NULL),'[]'),
        'replies',coalesce((SELECT jsonb_agg(item ORDER BY created_at,id) FROM projection WHERE parent_id IS NOT NULL),'[]'))
    ELSE jsonb_build_object('page',page,'total',total,
        'comments',coalesce((SELECT jsonb_agg(item ORDER BY pos,parent_id NULLS FIRST,created_at,id) FROM projection),'[]'))
    END INTO answer FROM paging;
  RETURN answer;
END;
$$;

CREATE FUNCTION moony84_private.mutate(app_name text,op text,v jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  a record; target bigint; parent bigint; nick text; body text; ticket uuid; fingerprint bytea;
  receipt moony84_private.receipts%ROWTYPE; next_value bigint;
BEGIN
  SELECT * INTO STRICT a FROM moony84_private.authorize(false);
  IF jsonb_typeof(v) IS DISTINCT FROM 'object' THEN RAISE invalid_parameter_value; END IF;
  -- App-local barrier also serializes submission retries with parent edits and deletes.
  SELECT next_id INTO next_value FROM moony84_private.routes
    WHERE scope=a.space AND app=app_name AND phase='member' FOR UPDATE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  SELECT nickname INTO nick FROM moony84_private.profiles WHERE scope=a.space AND uid=a.actor FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  IF op IN ('create','update') THEN
    body:=moony84_private.clean_text(v->>'content');
    IF jsonb_typeof(v->'content') IS DISTINCT FROM 'string' OR char_length(body) NOT BETWEEN 1 AND 500
      THEN RAISE invalid_parameter_value; END IF;
  END IF;
  IF op='create' THEN
    IF v-ARRAY['nickname','content','parent_id','submission_id']<>'{}'::jsonb
      OR jsonb_typeof(v->'submission_id') IS DISTINCT FROM 'string'
      OR v->>'submission_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      THEN RAISE invalid_parameter_value; END IF;
    IF v->'nickname' IS DISTINCT FROM to_jsonb(nick) THEN RAISE insufficient_privilege; END IF;
    IF v->>'parent_id' IS NOT NULL THEN parent:=moony84_private.parse_id(app_name,v->'parent_id'); END IF;
    ticket:=(v->>'submission_id')::uuid;
    fingerprint:=sha256(convert_to(v::text,'UTF8'));
    SELECT * INTO receipt FROM moony84_private.receipts
      WHERE scope=a.space AND app=app_name AND uid=a.actor AND submission=ticket;
    IF FOUND THEN
      IF receipt.signature<>fingerprint THEN RAISE invalid_parameter_value; END IF;
      target:=receipt.comment_id;
    ELSE
      IF parent IS NOT NULL AND NOT EXISTS (
        SELECT FROM moony84_private.comments WHERE scope=a.space AND app=app_name AND id=parent
          AND parent_id IS NULL AND deleted_at IS NULL
      ) THEN RAISE invalid_parameter_value; END IF;
      target:=next_value;
      UPDATE moony84_private.routes SET next_id=next_id+1 WHERE scope=a.space AND app=app_name;
      INSERT INTO moony84_private.comments(scope,app,id,parent_id,created_at,updated_at,nickname,content,face_type,owner_id)
        VALUES(a.space,app_name,target,parent,now(),now(),nick,body,'unknown',a.actor);
      INSERT INTO moony84_private.receipts VALUES(a.space,app_name,a.actor,ticket,fingerprint,target);
    END IF;
  ELSIF op IN ('update','delete') THEN
    target:=moony84_private.parse_id(app_name,v->'id');
    IF (op='update' AND v-ARRAY['id','content']<>'{}'::jsonb) OR
       (op='delete' AND v-'id'<>'{}'::jsonb) THEN RAISE invalid_parameter_value; END IF;
    SELECT parent_id INTO parent FROM moony84_private.comments
      WHERE scope=a.space AND app=app_name AND id=target AND owner_id=a.actor AND NOT imported AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
    IF op='update' THEN
      UPDATE moony84_private.comments SET content=body,updated_at=now()
        WHERE scope=a.space AND app=app_name AND id=target;
    ELSIF EXISTS(SELECT FROM moony84_private.comments WHERE scope=a.space AND app=app_name AND parent_id=target) THEN
      UPDATE moony84_private.comments SET content='',nickname='',owner_id=NULL,face_type='unknown',deleted_at=now(),updated_at=now()
        WHERE scope=a.space AND app=app_name AND id=target;
    ELSE
      DELETE FROM moony84_private.comments WHERE scope=a.space AND app=app_name AND id=target;
      IF parent IS NOT NULL AND app_name='sgt' THEN
        DELETE FROM moony84_private.comments WHERE scope=a.space AND app=app_name AND id=parent
          AND NOT imported AND deleted_at IS NOT NULL AND NOT EXISTS(
            SELECT FROM moony84_private.comments WHERE scope=a.space AND app=app_name AND parent_id=parent);
      END IF;
    END IF;
  ELSE RAISE invalid_parameter_value; END IF;
  RETURN CASE WHEN app_name='sgt' THEN jsonb_build_object('id',target) ELSE jsonb_build_object('id',target::text) END;
END;
$$;

-- Stop old writes at the same commit as the final snapshot. This trigger is never
-- attached by the additive installation. No TRUNCATE trigger or cross-table FK.
CREATE FUNCTION moony84_private.frozen() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  RAISE insufficient_privilege USING MESSAGE='Legacy comments are read-only';
END;
$$;

CREATE FUNCTION moony84_private.cutover(app_name text) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE src regclass; n bigint; reachable bigint; highest bigint;
BEGIN
  IF app_name='sgt' THEN src:='public.sgt_comments'::regclass;
  ELSIF app_name='kpop' THEN src:='public.kft_comments'::regclass;
  ELSE RAISE invalid_parameter_value; END IF;
  PERFORM 1 FROM moony84_private.routes WHERE scope='live' AND app=app_name AND phase='legacy' FOR UPDATE;
  IF NOT FOUND OR EXISTS(SELECT FROM moony84_private.comments WHERE scope='live' AND app=app_name)
    OR NOT EXISTS(SELECT FROM moony84_private.bridges WHERE scope='live' AND enabled) THEN
    RAISE object_not_in_prerequisite_state;
  END IF;
  EXECUTE format('LOCK TABLE %s IN SHARE ROW EXCLUSIVE MODE',src);
  IF NOT EXISTS(SELECT FROM pg_class WHERE oid=src AND relrowsecurity AND NOT relforcerowsecurity AND relowner=current_user::regrole)
    THEN RAISE insufficient_privilege; END IF;
  EXECUTE format('CREATE TRIGGER moony84_frozen BEFORE INSERT OR UPDATE OR DELETE ON %s
      FOR EACH ROW EXECUTE FUNCTION moony84_private.frozen()',src);
  EXECUTE format('INSERT INTO moony84_private.comments(scope,app,id,parent_id,created_at,updated_at,deleted_at,nickname,content,face_type,imported)
     SELECT ''live'',$1,id,parent_id,created_at,%s,deleted_at,nickname,content,face_type,true FROM %s',
     CASE WHEN app_name='sgt' THEN 'NULL' ELSE 'updated_at' END,src) USING app_name;
  GET DIAGNOSTICS n=ROW_COUNT;
  WITH RECURSIVE connected AS (
    SELECT id FROM moony84_private.comments WHERE scope='live' AND app=app_name AND parent_id IS NULL
    UNION ALL
    SELECT c.id FROM moony84_private.comments c JOIN connected p ON p.id=c.parent_id
      WHERE c.scope='live' AND c.app=app_name
  ) SELECT count(*),coalesce(max(id),0) INTO reachable,highest FROM connected;
  IF n<>reachable OR (app_name='sgt' AND highest>=2147483647) OR highest>=9223372036854775806
    THEN RAISE object_not_in_prerequisite_state; END IF;
  UPDATE moony84_private.routes SET phase='recovery',next_id=highest+1 WHERE scope='live' AND app=app_name;
END;
$$;

CREATE FUNCTION moony84_private.change_mode(which_space text,app_name text,expected text,target text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF (expected,target) NOT IN (('member','recovery'),('recovery','member'))
    THEN RAISE invalid_parameter_value; END IF;
  IF target='member' AND (NOT EXISTS(SELECT FROM moony84_private.bridges WHERE scope=which_space AND enabled)
    OR (which_space='qa' AND NOT EXISTS(SELECT FROM moony84_private.qa_permits WHERE expires_at>clock_timestamp())))
    THEN RAISE insufficient_privilege; END IF;
  UPDATE moony84_private.routes SET phase=target WHERE scope=which_space AND app=app_name AND phase=expected;
  IF NOT FOUND THEN RAISE object_not_in_prerequisite_state; END IF;
END;
$$;

-- Only wrappers with fixed identifiers are callable by the Data API.
DO $install$
DECLARE app text; op text; fname text; call text;
BEGIN
  FOREACH app IN ARRAY ARRAY['sgt','kpop'] LOOP
    FOREACH op IN ARRAY ARRAY['list','create','update','delete'] LOOP
      fname:='moony48_'||app||'_'||op;
      call:=CASE WHEN op='list' THEN format('moony84_private.list_comments(%L,p_input)',app)
                 ELSE format('moony84_private.mutate(%L,%L,p_input)',app,op) END;
      EXECUTE format('CREATE FUNCTION public.%I(p_input jsonb) RETURNS jsonb LANGUAGE sql VOLATILE
          SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS %L',fname,'SELECT '||call);
    END LOOP;
  END LOOP;
  FOREACH fname IN ARRAY ARRAY['moony48_sgt_list','moony48_sgt_create','moony48_sgt_update','moony48_sgt_delete',
   'moony48_kpop_list','moony48_kpop_create','moony48_kpop_update','moony48_kpop_delete',
   'moony48_profile_open','moony48_profile_save'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%I(jsonb) FROM PUBLIC,anon,authenticated,service_role',fname);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(jsonb) TO authenticated',fname);
    IF right(fname,5)='_list' THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(jsonb) TO anon',fname);
    END IF;
  END LOOP;
END;
$install$;
ALTER TABLE moony84_private.bridges ENABLE ROW LEVEL SECURITY;
ALTER TABLE moony84_private.qa_permits ENABLE ROW LEVEL SECURITY;
ALTER TABLE moony84_private.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE moony84_private.routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE moony84_private.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE moony84_private.receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA moony84_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA moony84_private FROM PUBLIC,anon,authenticated,service_role;
DO $check$
DECLARE r text; t regclass;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_schema_privilege(r,'moony84_private','USAGE,CREATE') OR EXISTS (
      SELECT FROM pg_class c WHERE c.relnamespace='moony84_private'::regnamespace AND c.relkind='r'
        AND has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))
      OR EXISTS (SELECT FROM pg_proc p WHERE p.pronamespace='moony84_private'::regnamespace AND has_function_privilege(r,p.oid,'EXECUTE'))
      THEN RAISE insufficient_privilege; END IF;
    FOREACH t IN ARRAY ARRAY['public.sgt_comments'::regclass,'public.kft_comments'::regclass] LOOP
      IF NOT has_table_privilege(r,t,'TRUNCATE') THEN RAISE object_not_in_prerequisite_state; END IF;
    END LOOP;
  END LOOP;
END;
$check$;
NOTIFY pgrst,'reload schema';
COMMIT;
