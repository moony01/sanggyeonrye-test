-- SGT release migration. Apply before deploying the client that selects deleted_at.
-- Keep this schema and the existing emergency ACL when rolling back the client.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '90s';
LOCK TABLE public.sgt_comments IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
  comment_table regclass := 'public.sgt_comments'::regclass;
  app_role text;
  routine regprocedure;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class
                 WHERE oid = comment_table AND relrowsecurity AND NOT relforcerowsecurity)
     OR EXISTS (SELECT 1 FROM pg_catalog.pg_attribute
                WHERE attrelid = comment_table AND attname = 'deleted_at' AND NOT attisdropped)
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint
                    WHERE conrelid = comment_table AND confrelid = comment_table
                      AND conname = 'sgt_comments_parent_id_fkey' AND contype = 'f'
                      AND confdeltype = 'c' AND convalidated)
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies
                    WHERE schemaname = 'public' AND tablename = 'sgt_comments'
                      AND policyname = 'Allow insert' AND cmd = 'INSERT'
                      AND roles = ARRAY['public'::name] AND with_check = 'true') THEN
    RAISE EXCEPTION 'SGT release preflight: unexpected table, FK, or insert policy';
  END IF;

  FOREACH app_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF pg_catalog.has_column_privilege(app_role, comment_table, 'password', 'SELECT')
       OR pg_catalog.has_any_column_privilege(app_role, comment_table, 'UPDATE')
       OR pg_catalog.has_table_privilege(app_role, comment_table, 'DELETE')
       OR NOT pg_catalog.has_table_privilege(app_role, comment_table, 'INSERT')
       OR NOT pg_catalog.has_column_privilege(app_role, comment_table, 'password', 'INSERT')
       OR EXISTS (
         SELECT 1 FROM unnest(ARRAY['id', 'created_at', 'nickname', 'content', 'face_type', 'parent_id']) AS fields(field)
         WHERE NOT pg_catalog.has_column_privilege(app_role, comment_table, field, 'SELECT')
       ) THEN
      RAISE EXCEPTION 'SGT release preflight: unexpected emergency ACL';
    END IF;
    FOREACH routine IN ARRAY ARRAY['public.update_sgt_comment(integer,text,text)'::regprocedure,
                                    'public.delete_sgt_comment(integer,text)'::regprocedure] LOOP
      IF NOT pg_catalog.has_function_privilege(app_role, routine, 'EXECUTE') THEN
        RAISE EXCEPTION 'SGT release preflight: missing established RPC access';
      END IF;
    END LOOP;
  END LOOP;
END;
$$;

ALTER TABLE public.sgt_comments
  ADD COLUMN deleted_at timestamptz,
  DROP CONSTRAINT sgt_comments_parent_id_fkey,
  ADD CONSTRAINT sgt_comments_parent_id_fkey
    FOREIGN KEY (parent_id) REFERENCES public.sgt_comments (id) ON DELETE RESTRICT;

GRANT SELECT (deleted_at) ON TABLE public.sgt_comments TO anon, authenticated;

ALTER POLICY "Allow insert" ON public.sgt_comments
  WITH CHECK (deleted_at IS NULL AND password !~ '^[[:space:]]*$');

CREATE OR REPLACE FUNCTION public.update_sgt_comment(row_id integer, password_input text, new_content text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  UPDATE public.sgt_comments
  SET content = btrim(new_content)
  WHERE id = row_id
    AND deleted_at IS NULL
    AND password = password_input
    AND password_input <> ''
    AND new_content !~ '^[[:space:]]*$'
    AND char_length(btrim(new_content)) <= 500;

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_sgt_comment(row_id integer, password_input text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  target_parent integer;
BEGIN
  SELECT c.parent_id INTO target_parent
  FROM public.sgt_comments AS c
  WHERE c.id = row_id AND c.deleted_at IS NULL
    AND c.password = password_input AND password_input <> '';

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Serialize reply removal with parent deletion and sibling cleanup.
  IF target_parent IS NOT NULL THEN
    PERFORM 1 FROM public.sgt_comments WHERE id = target_parent FOR UPDATE;
  END IF;

  PERFORM 1 FROM public.sgt_comments
  WHERE id = row_id AND deleted_at IS NULL AND password = password_input
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF EXISTS (SELECT 1 FROM public.sgt_comments WHERE parent_id = row_id) THEN
    UPDATE public.sgt_comments
    SET deleted_at = now(), content = '', nickname = '', password = '', face_type = NULL
    WHERE id = row_id AND deleted_at IS NULL AND password = password_input;
    RETURN FOUND;
  END IF;

  DELETE FROM public.sgt_comments
  WHERE id = row_id AND deleted_at IS NULL AND password = password_input;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF target_parent IS NOT NULL THEN
    DELETE FROM public.sgt_comments AS parent
    WHERE parent.id = target_parent AND parent.deleted_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.sgt_comments WHERE parent_id = parent.id);
  END IF;
  RETURN true;
END;
$$;

COMMIT;
