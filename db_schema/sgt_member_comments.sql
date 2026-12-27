-- Local transition candidate for the post-57 SGT catalog. Never bootstrap a live DB here.
-- Run as the sgt_comments owner, with access to the home project's private verifier.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '90s';
LOCK TABLE public.sgt_comments IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_class WHERE oid='public.sgt_comments'::regclass
      AND relrowsecurity AND NOT relforcerowsecurity AND relowner=current_user::regrole)
    OR NOT EXISTS (SELECT FROM pg_catalog.pg_constraint WHERE conrelid='public.sgt_comments'::regclass
      AND confrelid=conrelid AND conname='sgt_comments_parent_id_fkey' AND confdeltype='r' AND convalidated)
    OR NOT has_function_privilege(current_user, 'moony48_private.current_uid()', 'EXECUTE')
    OR NOT has_schema_privilege(current_user, 'moony48_private', 'USAGE')
    OR NOT has_column_privilege('anon','public.sgt_comments','deleted_at','SELECT')
    OR has_column_privilege('anon','public.sgt_comments','password','SELECT')
    OR has_column_privilege('authenticated','public.sgt_comments','password','SELECT') THEN
    RAISE EXCEPTION 'SGT requires the release catalog, table owner and common session verifier';
  END IF;
  -- A cycle in historical data must not silently disappear from the public thread list.
  IF EXISTS (
    WITH RECURSIVE reachable AS (
      SELECT id FROM public.sgt_comments WHERE parent_id IS NULL
      UNION ALL
      SELECT c.id FROM public.sgt_comments c JOIN reachable p ON c.parent_id=p.id
    )
    SELECT id FROM public.sgt_comments EXCEPT SELECT id FROM reachable
  ) THEN
    RAISE EXCEPTION 'SGT contains unreachable comments';
  END IF;
END;
$$;

-- NULL on every historical row, including tombstones. No email or password matching.
ALTER TABLE public.sgt_comments ADD COLUMN owner_id uuid;
DROP POLICY "Allow insert" ON public.sgt_comments;
DROP POLICY IF EXISTS "Allow update" ON public.sgt_comments;
DROP POLICY IF EXISTS "Allow delete" ON public.sgt_comments;
REVOKE ALL ON public.sgt_comments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.sgt_comments_id_seq FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, created_at, nickname, content, face_type, parent_id, deleted_at)
  ON public.sgt_comments TO anon, authenticated;

-- Inert even if a stale API schema or a future grant exposes the legacy signatures.
CREATE OR REPLACE FUNCTION public.update_sgt_comment(row_id integer, password_input text, new_content text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS 'SELECT false';
CREATE OR REPLACE FUNCTION public.delete_sgt_comment(row_id integer, password_input text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS 'SELECT false';
REVOKE ALL ON FUNCTION public.update_sgt_comment(integer,text,text),
  public.delete_sgt_comment(integer,text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.moony48_sgt_list(p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  viewer uuid := moony48_private.current_uid();
  requested integer;
  anchor integer;
  total integer;
  result jsonb;
BEGIN
  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object'
     OR p_input - ARRAY['page','anchor'] <> '{}'::jsonb
     OR (p_input ? 'page' AND (jsonb_typeof(p_input->'page') <> 'number' OR p_input->>'page' !~ '^[1-9][0-9]*$'))
     OR (p_input ? 'anchor' AND (jsonb_typeof(p_input->'anchor') <> 'number' OR p_input->>'anchor' !~ '^[1-9][0-9]*$')) THEN
    RAISE invalid_parameter_value;
  END IF;
  requested := coalesce((p_input->>'page')::integer,1);
  anchor := (p_input->>'anchor')::integer;
  SELECT count(*) INTO total FROM public.sgt_comments WHERE parent_id IS NULL;
  IF anchor IS NOT NULL THEN
    -- Locate the exact thread even if new roots arrived during login.
    WITH RECURSIVE ancestors AS (
      SELECT id, parent_id FROM public.sgt_comments WHERE id=anchor
      UNION ALL
      SELECT c.id,c.parent_id FROM public.sgt_comments c JOIN ancestors a ON c.id=a.parent_id
    ), numbered AS (
      SELECT id, row_number() OVER (ORDER BY created_at DESC, id DESC) AS pos
      FROM public.sgt_comments WHERE parent_id IS NULL
    )
    SELECT coalesce((SELECT 1 + (n.pos-1)/10 FROM numbered n JOIN ancestors a USING(id)),requested)
      INTO requested;
  END IF;
  requested := least(requested, greatest(1,ceil(total / 10.0)::integer));
  WITH RECURSIVE roots AS (
    SELECT id FROM public.sgt_comments WHERE parent_id IS NULL
    ORDER BY created_at DESC,id DESC LIMIT 10 OFFSET (requested-1)*10
  ), thread AS (
    SELECT id, id AS root_id FROM roots
    UNION ALL
    SELECT c.id,t.root_id FROM public.sgt_comments c JOIN thread t ON c.parent_id=t.id
  ), projected AS (
    SELECT c.id,c.created_at,c.parent_id,jsonb_build_object(
      'id',c.id,'parent_id',c.parent_id,'root_id',t.root_id,'created_at',c.created_at,
      'nickname',c.nickname,'content',c.content,'face_type',c.face_type,'deleted_at',c.deleted_at,
      'mine',coalesce(c.owner_id=viewer AND c.deleted_at IS NULL,false)
    ) AS item
    FROM public.sgt_comments c JOIN thread t USING(id)
  )
  SELECT jsonb_build_object('page',requested,'count',total,
    'comments',coalesce(jsonb_agg(item ORDER BY created_at DESC,id DESC) FILTER (WHERE parent_id IS NULL),'[]'),
    'replies',coalesce(jsonb_agg(item ORDER BY created_at,id) FILTER (WHERE parent_id IS NOT NULL),'[]'))
  INTO result FROM projected;
  RETURN result;
END;
$$;

CREATE FUNCTION public.moony48_sgt_create(p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  viewer uuid := moony48_private.current_uid();
  parent integer;
  inserted integer;
  author text := btrim(p_input->>'nickname');
  body text := btrim(p_input->>'content');
BEGIN
  IF viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object'
     OR p_input - ARRAY['nickname','content','parent_id'] <> '{}'::jsonb
     OR jsonb_typeof(p_input->'nickname') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_input->'content') IS DISTINCT FROM 'string'
     OR author ~ '^[[:space:]]*$' OR char_length(author)>20
     OR body ~ '^[[:space:]]*$' OR char_length(body)>500 THEN
    RAISE invalid_parameter_value;
  END IF;
  IF p_input->>'parent_id' IS NOT NULL THEN
    IF jsonb_typeof(p_input->'parent_id') <> 'number' OR p_input->>'parent_id' !~ '^[1-9][0-9]*$' THEN
      RAISE invalid_parameter_value;
    END IF;
    parent := (p_input->>'parent_id')::integer;
    PERFORM 1 FROM public.sgt_comments WHERE id=parent AND parent_id IS NULL AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE invalid_parameter_value; END IF;
  END IF;
  INSERT INTO public.sgt_comments(nickname,content,parent_id,password,owner_id)
    VALUES (author,body,parent,'',viewer) RETURNING id INTO inserted;
  RETURN jsonb_build_object('id',inserted);
END;
$$;

CREATE FUNCTION public.moony48_sgt_update(p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  viewer uuid := moony48_private.current_uid();
  target integer;
  body text := btrim(p_input->>'content');
BEGIN
  IF viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR p_input - ARRAY['id','content'] <> '{}'::jsonb
     OR jsonb_typeof(p_input->'id') IS DISTINCT FROM 'number' OR p_input->>'id' !~ '^[1-9][0-9]*$'
     OR jsonb_typeof(p_input->'content') IS DISTINCT FROM 'string'
     OR body ~ '^[[:space:]]*$' OR char_length(body)>500 THEN
    RAISE invalid_parameter_value;
  END IF;
  target := (p_input->>'id')::integer;
  UPDATE public.sgt_comments SET content=body WHERE id=target AND owner_id=viewer AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  RETURN jsonb_build_object('id',target);
END;
$$;

CREATE FUNCTION public.moony48_sgt_delete(p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  viewer uuid := moony48_private.current_uid();
  target integer;
  parent integer;
BEGIN
  IF viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR p_input - 'id' <> '{}'::jsonb
     OR jsonb_typeof(p_input->'id') IS DISTINCT FROM 'number' OR p_input->>'id' !~ '^[1-9][0-9]*$' THEN
    RAISE invalid_parameter_value;
  END IF;
  target := (p_input->>'id')::integer;
  SELECT parent_id INTO parent FROM public.sgt_comments WHERE id=target AND owner_id=viewer AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;

  -- Lock parent first, like the previous release. No cascading deletes.
  IF parent IS NOT NULL THEN
    PERFORM 1 FROM public.sgt_comments WHERE id=parent FOR UPDATE;
  END IF;
  PERFORM 1 FROM public.sgt_comments WHERE id=target AND owner_id=viewer AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;

  IF EXISTS (SELECT FROM public.sgt_comments WHERE parent_id=target) THEN
    UPDATE public.sgt_comments SET deleted_at=now(), nickname='', content='', face_type=NULL, password='', owner_id=NULL
      WHERE id=target;
  ELSE
    DELETE FROM public.sgt_comments WHERE id=target;
    IF parent IS NOT NULL THEN
      DELETE FROM public.sgt_comments WHERE id=parent AND deleted_at IS NOT NULL
        AND NOT EXISTS (SELECT FROM public.sgt_comments WHERE parent_id=parent);
    END IF;
  END IF;
  RETURN jsonb_build_object('id',target);
END;
$$;

REVOKE ALL ON FUNCTION public.moony48_sgt_list(jsonb), public.moony48_sgt_create(jsonb),
  public.moony48_sgt_update(jsonb), public.moony48_sgt_delete(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.moony48_sgt_list(jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.moony48_sgt_create(jsonb), public.moony48_sgt_update(jsonb),
  public.moony48_sgt_delete(jsonb) TO authenticated;

-- Reject unexpected inherited privileges or policies instead of completing a partial transition.
DO $$
DECLARE
  app_role text;
  comments regclass := 'public.sgt_comments'::regclass;
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_policies
             WHERE schemaname='public' AND tablename='sgt_comments' AND cmd <> 'SELECT') THEN
    RAISE EXCEPTION 'SGT contains an unexpected write policy';
  END IF;
  FOREACH app_role IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_any_column_privilege(app_role,comments,'INSERT,UPDATE')
       OR has_table_privilege(app_role,comments,'DELETE,TRUNCATE')
       OR has_column_privilege(app_role,comments,'password','SELECT')
       OR has_column_privilege(app_role,comments,'owner_id','SELECT')
       OR has_function_privilege(app_role,'public.update_sgt_comment(integer,text,text)','EXECUTE')
       OR has_function_privilege(app_role,'public.delete_sgt_comment(integer,text)','EXECUTE')
       OR has_schema_privilege(app_role,'moony48_private','USAGE')
       OR has_function_privilege(app_role,'moony48_private.current_uid()','EXECUTE') THEN
      RAISE EXCEPTION 'Unexpected SGT or verifier privileges';
    END IF;
  END LOOP;
END;
$$;
COMMIT;
