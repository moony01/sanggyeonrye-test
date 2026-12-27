// Run only from the networkless regression harness. No external database URL or token.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { spawnSync } = require("node:child_process");
const db = require.main === module ? process.argv[2] : process.env.SGT_SYNTHETIC_CONTAINER;
const mode = process.argv[3];
assert.match(db, /^[a-f0-9]{64}$/);
const sandbox = spawnSync(
  "docker",
  [
    "container",
    "inspect",
    "--format",
    '{{ .HostConfig.NetworkMode }}:{{ index .Config.Labels "sgt.qa.disposable" }}',
    db,
  ],
  { encoding: "utf8" },
);
assert.equal(sandbox.stdout.trim(), "none:yes", "networkless disposable SGT fixture required");
function docker(args, input) {
  return spawnSync("docker", ["exec", "-i", db, ...args], { input, encoding: "utf8" });
}
function sql(text, expectedError) {
  const res = docker(
    [
      "psql",
      "-XqAt",
      "-h",
      "/tmp/sgt-test",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-v",
      "VERBOSITY=sqlstate",
      "-f",
      "-",
    ],
    text,
  );
  if (expectedError) {
    assert.ok(
      res.status !== 0 && res.stderr.includes(expectedError),
      "expected SQLSTATE " + expectedError,
    );
  } else {
    assert.equal(res.status, 0, res.stderr.slice(-110));
  }
  return res.stdout.trim();
}
const uid = (n) => "20000000-0000-0000-0000-00000000000" + n;
const sid = (n) => "10000000-0000-0000-0000-00000000000" + n;
function role(n, session = n === "anon" || n === "direct" ? "authenticator" : "moony48_gateway") {
  const claims = { sub: uid(n === 2 ? 2 : 1), session_id: sid(n === "direct" ? 1 : n), exp: 4000000000 };
  if (n === "expired") Object.assign(claims, { exp: 1, session_id: sid(1) });
  if (n === "mismatch") claims.session_id = sid(2);
  return `SET SESSION AUTHORIZATION ${session}; BEGIN; SET LOCAL ROLE ${n === "anon" ? "anon" : "authenticated"};
    SET LOCAL request.jwt.claims = '${JSON.stringify(claims)}';`;
}
const rpc = (op, args) =>
  `SELECT public.moony48_sgt_${op}('${JSON.stringify(args).replaceAll("'", "''")}'::jsonb);`;
function run(n, op, args) {
  return JSON.parse(sql(role(n) + rpc(op, args) + "COMMIT;"));
}
function snapshot() {
  return sql("select md5(string_agg(c::text, ',' order by id)) from public.sgt_comments c;");
}
function reject(n, query, code = "42501") {
  const before = snapshot();
  sql(role(n) + query, code);
  assert.equal(snapshot(), before, "denied operation changed stored data");
}
const root = { nickname: "Tester", content: "New", parent_id: null };
const reply = { ...root, parent_id: 1 };
function publicRoutes() {
  function request(path, body, method = body ? "POST" : "GET") {
    const r = docker(
      [
        "curl",
        "-sS",
        "--max-time",
        "5",
        "-o",
        "/dev/null",
        "-w",
        "%{http_code}",
        "-X",
        method,
        "-H",
        "Content-Type: application/json",
        ...(body ? ["--data-binary", "@-"] : []),
        "http://127.0.0.1:3000/" + path,
      ],
      body && JSON.stringify(body),
    );
    assert.equal(r.status, 0);
    return Number(r.stdout);
  }
  const before = snapshot();
  assert.equal(request("rpc/moony48_sgt_list", { p_input: { page: 1 } }), 200);
  assert.equal(request("sgt_comments?select=id,content,parent_id,deleted_at"), 200);
  for (const [path, body, method] of [
    ["sgt_comments?select=password"],
    ["sgt_comments?select=owner_id"],
    ["sgt_comments?select=*"],
    ["sgt_comments", { ...root, password: "fixture" }],
    ["sgt_comments?id=eq.1", root, "PATCH"],
    ["sgt_comments?id=eq.1", null, "DELETE"],
    ["rpc/delete_sgt_comment", { row_id: 1, password_input: "fixture" }],
    ["rpc/update_sgt_comment", { row_id: 2, password_input: "fixture", new_content: "Denied" }],
    ...["create", "update", "delete"].map((op) => ["rpc/moony48_sgt_" + op, { p_input: reply }]),
  ])
    assert.ok(
      [401, 403, 404].includes(request(path, body, method)),
      "unexpected API status for " + path,
    );
  assert.equal(snapshot(), before);
  console.log(
    "PASS PostgREST public list 200, table/private columns, legacy and member writes denied; re-read unchanged",
  );
}

function transition() {
  const migration = "db_schema/sgt_member_comments.sql";
  assert.ok(fs.existsSync(migration), "missing local SGT membership migration");
  const source = fs.readFileSync(migration, "utf8");
  const metadata = () =>
    sql(`
    SELECT relacl FROM pg_class WHERE oid='public.sgt_comments'::regclass;
    SELECT md5(string_agg(p::text,',' ORDER BY policyname)) FROM pg_policies p WHERE tablename='sgt_comments';
    SELECT md5(string_agg(p::text,',' ORDER BY proname)) FROM pg_proc p WHERE proname LIKE '%sgt%';
    SELECT count(*) FROM pg_attribute WHERE attrelid='public.sgt_comments'::regclass AND NOT attisdropped;
  `) + snapshot();
  const before = metadata();
  sql(source.replace(/^COMMIT;$/m, "SELECT 1/0; COMMIT;"), "22012");
  assert.equal(metadata(), before);
  sql(source);
  const archived = () =>
    sql("SELECT count(*) FROM sgt_comments WHERE owner_id IS NULL AND deleted_at IS NULL;");
  assert.equal(archived(), "12");
  const old = run("anon", "list", { page: 1, anchor: 2 });
  assert.equal(old.page, 2);
  assert.equal(old.count, 11);
  assert.equal(old.comments[0].content, "Public root");
  assert.equal(old.replies[0].parent_id, 1);
  assert.equal(old.replies[0].content, "Public reply");
  assert.doesNotMatch(JSON.stringify(old), /owner_id|password|fixture|email|20000000-/);
  console.log(
    "PASS forced rollback + retry; before 11 roots + 1 reply, after 11 + 1, connection and public projection intact",
  );
  for (const n of ["anon", "direct", 1, 2]) {
    for (const q of [
      "SELECT password FROM sgt_comments;",
      "SELECT owner_id FROM sgt_comments;",
      "INSERT INTO sgt_comments(nickname,content,password) VALUES ('a','b','c');",
      "UPDATE sgt_comments SET content='x' WHERE id=1;",
      "DELETE FROM sgt_comments WHERE id=2;",
      "UPDATE sgt_comments SET owner_id='" + uid(1) + "' WHERE id=1;",
      "SELECT public.update_sgt_comment(1,'fixture','new');",
      "SELECT public.delete_sgt_comment(2,'fixture');",
      "SELECT moony48_private.current_uid();",
    ])
      reject(n, q);
    for (const id of [1, 2]) {
      reject(n, rpc("update", { id, content: "bad" }));
      reject(n, rpc("delete", { id }));
    }
  }
  const { id } = run(1, "create", root);
  const row = (id) =>
    JSON.parse(
      sql(`SELECT coalesce((SELECT json_build_array(owner_id,content,parent_id,
    deleted_at IS NOT NULL,nickname) FROM sgt_comments WHERE id=${id}), 'null'::json);`),
    );
  assert.deepEqual(row(id), [uid(1), "New", null, false, "Tester"]);
  for (const n of ["anon", "direct", 3, 4, 5, 6, 7, "expired", "mismatch"]) {
    assert.ok(run(n, "list", { page: 1 }).comments.every((c) => c.mine === false));
    reject(n, rpc("create", root));
    reject(n, rpc("create", reply));
    reject(n, rpc("update", { id, content: "Denied" }));
    reject(n, rpc("delete", { id }));
  }
  console.log(
    "PASS anon, direct authenticated, session/JWT expiry, missing or unverified email, collision pending, cancelled and mismatched uid; denied writes unchanged",
  );
  for (const args of [
    { ...root, owner_id: uid(2) },
    { ...root, email: "synthetic" },
    { ...root, password: "fixture" },
    { ...root, face_type: "unknown" },
    { ...root, nickname: "x".repeat(21) },
    { ...root, content: "x".repeat(501) },
    { ...root, content: "\t\n" },
    { ...root, nickname: false },
    { ...root, parent_id: 2 },
    { ...root, parent_id: 9999 },
  ]) {
    reject(1, rpc("create", args), "22023");
  }
  const legacyChild = run(1, "create", reply).id;
  const child = run(2, "create", { ...reply, parent_id: id }).id;
  assert.equal(row(legacyChild)[2], 1);
  assert.equal(run(1, "list", { page: 2 }).replies.find((c) => c.id === legacyChild).mine, true);
  assert.equal(run(1, "list", { page: 1 }).comments.find((c) => c.id === id).mine, true);
  assert.equal(run(2, "list", { page: 1 }).comments.find((c) => c.id === id).mine, false);
  for (const [owner, other, target] of [
    [1, 2, id],
    [2, 1, child],
    [1, 2, legacyChild],
  ]) {
    reject(other, rpc("update", { id: target, content: "Denied" }));
    reject(other, rpc("delete", { id: target }));
    reject(owner, rpc("update", { id: target, content: "\t" }), "22023");
    reject(owner, rpc("update", { id: target, content: "x", owner_id: uid(other) }), "22023");
    assert.equal(run(owner, "update", { id: target, content: "x".repeat(500) }).id, target);
    assert.equal(row(target)[1].length, 500);
  }
  assert.equal(run(1, "delete", { id }).id, id);
  assert.deepEqual(row(id), [null, "", null, true, ""]);
  assert.deepEqual(row(child), [uid(2), "x".repeat(500), id, false, "Tester"]);
  reject(1, rpc("create", { ...reply, parent_id: id }), "22023");
  reject(1, rpc("delete", { id }));
  assert.equal(run(2, "delete", { id: child }).id, child);
  assert.equal(row(child), null);
  assert.equal(row(id), null);
  assert.equal(run(1, "delete", { id: legacyChild }).id, legacyChild);
  assert.equal(row(legacyChild), null);
  assert.deepEqual(run("anon", "list", { page: 2 }), old);
  console.log(
    "PASS owners re-read on root + both replies; cross-account denied; parent scrubbed with 1 linked reply; cleanup returns to 12 archived rows",
  );
  sql("UPDATE moony48_private.approvals SET approved=false WHERE id='" + sid(1) + "';");
  reject(1, rpc("create", root));
  sql("DELETE FROM auth.sessions WHERE id='" + sid(2) + "';");
  reject(2, rpc("create", reply));
  console.log("PASS revoked ledger and removed session cannot write; stored rows unchanged");
}
if (require.main === module) {
  if (mode === "transition") transition();
  else if (mode === "public") publicRoutes();
  else throw new Error("Unexpected test phase");
} else {
  // One last isolated journey through the real UI logic and this run's RPCs.
  // Approved fixture 1 was revoked by the preceding SQL regression.
  sql("UPDATE moony48_private.approvals SET approved=true WHERE id='" + sid(1) + "';");
  module.exports = { run };
}
