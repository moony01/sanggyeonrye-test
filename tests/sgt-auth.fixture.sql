-- Stand-in for the home project's authorization predicate. Isolated test runner ONLY.
CREATE ROLE moony48_gateway LOGIN NOINHERIT;
GRANT authenticated, anon TO moony48_gateway;
CREATE SCHEMA auth;
CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid NOT NULL, not_after timestamptz);
CREATE SCHEMA moony48_private;
CREATE TABLE moony48_private.approvals (id uuid PRIMARY KEY, approved boolean NOT NULL);
INSERT INTO auth.sessions
SELECT ('10000000-0000-0000-0000-00000000000' || i)::uuid,
       ('20000000-0000-0000-0000-00000000000' || CASE WHEN i=2 THEN 2 ELSE 1 END)::uuid,
       CASE WHEN i = 3 THEN now() - interval '1 minute' END
FROM generate_series(1,7) i;
INSERT INTO moony48_private.approvals SELECT id, right(id::text,1)::integer < 4 FROM auth.sessions;

CREATE FUNCTION moony48_private.current_uid() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.user_id FROM auth.sessions s
  JOIN moony48_private.approvals a USING (id)
  CROSS JOIN (SELECT nullif(current_setting('request.jwt.claims',true),'')::jsonb AS claims) c
  WHERE session_user = 'moony48_gateway' AND a.approved
    AND s.id::text = claims->>'session_id' AND s.user_id::text = claims->>'sub'
    AND (claims->>'exp')::numeric > extract(epoch FROM now())
    AND (s.not_after IS NULL OR s.not_after > now())
$$;
REVOKE ALL ON FUNCTION moony48_private.current_uid() FROM PUBLIC;
