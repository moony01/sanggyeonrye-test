const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const http = require("node:http");
const { readCandidate } = require("./emergency-comment-candidate");

const [, , container, mode] = process.argv;
const fields = "id,created_at,nickname,content,face_type,parent_id";
const candidateFields = fields + ",deleted_at";

function request(path, method = "GET", payload) {
  const args = ["exec", "-i", container, "curl", "-sS", "--max-time", "5", "-i",
    "-X", method];
  if (method === "GET") args.push("-H", "Prefer: count=exact");
  if (payload !== undefined) {
    args.push("-H", "Content-Type: application/json", "--data-binary", "@-");
  }
  args.push("http://127.0.0.1:3000" + path);
  const raw = execFileSync("docker", args, {
    input: payload === undefined ? undefined : JSON.stringify(payload),
    encoding: "utf8",
  });
  const separator = raw.indexOf("\r\n\r\n");
  const headers = raw.slice(0, separator);
  const body = raw.slice(separator + 4);
  return {
    status: Number(headers.split(" ")[1]),
    data: body ? JSON.parse(body) : null,
    count: Number(headers.match(/content-range:[^\r\n]*\/(\d+)/i)?.[1]),
  };
}

function rows(query, columns = candidateFields) {
  const response = request("/sgt_comments?select=" + columns + "&" + query);
  assert.ok(response.status === 200 || response.status === 206);
  return response;
}

function insert(nickname, content, password, parentId) {
  return request("/sgt_comments", "POST",
    [{ nickname, password, content, face_type: "unknown", parent_id: parentId }]);
}

function post(nickname, content, password, parentId = null) {
  const response = insert(nickname, content, password, parentId);
  assert.equal(response.status, 201, "the deployed insert payload must be accepted");
  assert.equal(response.data, null, "insert returns no representation");
}

function checkInsertPassword(nickname, content, validPassword, parentId = null) {
  const kind = parentId === null ? "root" : "reply";
  const reload = () => rows("order=id.asc");
  for (const [input, password] of [["empty", ""], ["whitespace", "   "]]) {
    const before = reload();
    assert.equal(before.count, before.data.length);
    const response = insert(nickname, content, password, parentId);
    assert.ok([401, 403].includes(response.status), kind + " must reject " + input);
    assert.equal(response.data.code, "42501");
    const after = reload();
    assert.equal(after.count, before.count);
    assert.deepEqual(after.data, before.data);
    console.log("SGT synthetic INSERT evidence " + JSON.stringify({
      kind, input, status: response.status, code: response.data.code,
      before: before.count, after: after.count, publicRowsUnchanged: true,
    }));
  }

  const before = reload();
  post(nickname, content, validPassword, parentId);
  const after = reload();
  assert.equal(after.count, before.count + 1);
  assert.deepEqual(after.data.slice(0, -1), before.data);
  const inserted = after.data.at(-1);
  assert.equal(inserted.nickname, nickname);
  assert.equal(inserted.content, content);
  assert.equal(inserted.parent_id, parentId);
  assert.equal(inserted.deleted_at, null);
  console.log("SGT synthetic INSERT evidence " + JSON.stringify({
    kind, input: "valid", status: 201, before: before.count, after: after.count,
    insertedRowReloaded: true, previousRowsUnchanged: true,
  }));
  return inserted;
}

function rpc(action, id, password, content) {
  const payload = { row_id: id, password_input: password };
  if (content !== undefined) payload.new_content = content;
  const response = request("/rpc/" + action + "_sgt_comment", "POST", payload);
  assert.equal(response.status, 200);
  return response.data;
}

function denied(path, method = "GET", payload) {
  const response = request(path, method, payload);
  assert.ok([401, 403].includes(response.status), "expected privilege denial, got " + response.status);
}

function checkPublicRoutes(columns) {
  denied("/sgt_comments?select=password");
  denied("/sgt_comments?select=*");
  denied("/sgt_comments?id=eq.1", "PATCH", { content: "Denied" });
  denied("/sgt_comments?id=eq.1", "DELETE");
  assert.ok(rows("parent_id=is.null&order=created_at.desc,id.desc", columns).count > 0);
}

function runBaseline() {
  post("합성 작성자", "긴급 기준선 원글", "baseline-root-fixture");
  const [root] = rows("parent_id=is.null", fields).data;
  post("합성 답글 작성자", "긴급 기준선 답글", "baseline-reply-fixture", root.id);
  const [reply] = rows("parent_id=eq." + root.id, fields).data;
  assert.equal(reply.content, "긴급 기준선 답글");
  assert.equal(rpc("update", root.id, "wrong-fixture", "Denied"), false);
  assert.equal(rpc("update", reply.id, "baseline-reply-fixture", "수정한 긴급 기준선 답글"), true);
  assert.equal(rows("id=eq." + reply.id, fields).data[0].content, "수정한 긴급 기준선 답글");
  post("합성 작성자", "삭제 확인용 단독 글", "baseline-delete-fixture");
  const [leaf] = rows("content=eq." + encodeURIComponent("삭제 확인용 단독 글"), fields).data;
  assert.equal(rpc("delete", leaf.id, "baseline-delete-fixture"), true);
  assert.equal(rows("id=eq." + leaf.id, fields).data.length, 0);
  checkPublicRoutes(fields);
  const premature = request("/sgt_comments?select=" + candidateFields + "&limit=1");
  assert.equal(premature.status, 400, "release ordering must require the new column before Pages");
  assert.equal(premature.data.code, "42703");
  console.log("PASS emergency ACL baseline: deployed public projection, root/reply INSERT and reload, legacy RPCs");
  console.log("PASS release guard: pre-migration DB supports the deployed client, but requires deleted_at before the new Pages build");
}

function runCandidate() {
  checkPublicRoutes(candidateFields);
  denied("/sgt_comments", "POST", [{
    nickname: "합성 작성자", content: "삭제 표식 삽입 거부", password: "candidate-marker-fixture",
    face_type: "unknown", parent_id: null, deleted_at: "2026-01-01T00:00:00Z",
  }]);
  assert.equal(rows("id=eq.1").data[0].content, "긴급 기준선 원글");
  const rootContent = "타인 답글을 보존할 합성 원글";
  const root = checkInsertPassword("합성 원글 작성자", rootContent, "candidate-root-fixture");
  checkInsertPassword("독립 답글 작성자", "독립 관리할 합성 답글", "candidate-reply-fixture", root.id);
  post("다른 답글 작성자", "검증 후 남는 합성 답글", "candidate-other-fixture", root.id);
  const replyQuery = "parent_id=eq." + root.id + "&order=created_at.asc,id.asc";
  const repliesBefore = rows(replyQuery).data;
  const [first, second] = repliesBefore;
  assert.ok(first.id < second.id);
  assert.equal(first.parent_id, root.id);

  for (const bad of ["", null, "wrong-fixture"]) {
    assert.equal(rpc("delete", root.id, bad), false);
    assert.equal(rpc("update", root.id, bad, "Denied"), false);
  }
  assert.equal(rpc("delete", first.id, "candidate-root-fixture"), false);
  assert.equal(rpc("update", first.id, "candidate-root-fixture", "Denied"), false);
  assert.equal(rpc("update", root.id, "candidate-root-fixture", "\t\n"), false);
  assert.equal(rpc("update", root.id, "candidate-root-fixture", "x".repeat(501)), false);
  assert.deepEqual(rows("id=eq." + root.id).data, [root]);
  assert.deepEqual(rows(replyQuery).data, repliesBefore);
  assert.equal(rpc("update", root.id, "candidate-root-fixture", "x".repeat(500)), true);
  assert.equal(rows("id=eq." + root.id).data[0].content.length, 500);

  assert.equal(rpc("delete", root.id, "candidate-root-fixture"), true);
  assert.equal(rpc("delete", root.id, "candidate-root-fixture"), false);
  assert.equal(rpc("update", root.id, "candidate-root-fixture", "Denied"), false);
  const [deleted] = rows("id=eq." + root.id).data;
  assert.ok(deleted.deleted_at);
  assert.equal(deleted.nickname, "");
  assert.equal(deleted.content, "");
  const repliesAfterParentDelete = rows(replyQuery).data;
  assert.deepEqual(repliesAfterParentDelete, repliesBefore);
  assert.deepEqual(rows(replyQuery, fields).data, repliesBefore.map(({ deleted_at, ...row }) => row));
  const [legacyParent] = rows("id=eq." + root.id, fields).data;
  assert.equal(legacyParent.content, "");
  assert.equal(legacyParent.nickname, "");
  assert.equal(rpc("update", first.id, "candidate-reply-fixture", "수정한 합성 답글"), true);
  assert.equal(rows("id=eq." + first.id).data[0].content, "수정한 합성 답글");
  assert.equal(rpc("delete", first.id, "candidate-reply-fixture"), true);
  const repliesAfterOwnDelete = rows(replyQuery).data;
  assert.deepEqual(repliesAfterOwnDelete, [second]);

  const missingParent = request("/sgt_comments", "POST", [{
    nickname: "합성 재시도", content: "등록 거부", password: "candidate-retry-fixture",
    face_type: "unknown", parent_id: 999999,
  }]);
  assert.equal(missingParent.status, 409);
  post("합성 재시도", "실패 후 성공한 합성 답글", "candidate-retry-fixture", root.id);
  const [retried] = rows("parent_id=eq." + root.id + "&content=eq." + encodeURIComponent("실패 후 성공한 합성 답글")).data;
  assert.equal(rpc("delete", retried.id, "candidate-retry-fixture"), true);
  assert.equal(rows("parent_id=eq." + root.id).data[0].id, second.id);

  post("합성 작성자", "스레드 정리용 합성 원글", "cleanup-root-fixture");
  const [cleanupRoot] = rows("content=eq." + encodeURIComponent("스레드 정리용 합성 원글")).data;
  post("합성 답글 작성자", "스레드 정리용 합성 답글", "cleanup-reply-fixture", cleanupRoot.id);
  const [cleanupReply] = rows("parent_id=eq." + cleanupRoot.id).data;
  assert.equal(rpc("delete", cleanupRoot.id, "cleanup-root-fixture"), true);
  assert.equal(rpc("delete", cleanupReply.id, "cleanup-reply-fixture"), true);
  assert.equal(rows("id=eq." + cleanupRoot.id).data.length, 0);

  for (let pageItem = 0; pageItem < 9; pageItem++) {
    post("합성 페이지 작성자", "페이지 확인용 합성 원글 " + pageItem, "candidate-page-fixture");
  }
  const firstPage = rows("parent_id=is.null&order=created_at.desc,id.desc&limit=10");
  const lastPage = rows("parent_id=is.null&order=created_at.desc,id.desc&limit=10&offset=10");
  assert.equal(firstPage.count, 11);
  assert.equal(firstPage.data.length, 10);
  assert.equal(lastPage.data.length, 1);
  assert.ok(firstPage.data.every((row) => row.id !== lastPage.data[0].id));
  console.log("SGT synthetic storage GET evidence " + JSON.stringify({
    rootAndReplyInsertReloaded: true,
    rejectedWritesLeftParentAndRepliesUnchanged: true,
    acceptedEditReloaded: true,
    parentDeletedMarkerReloaded: true,
    repliesBeforeParentDeletion: repliesBefore.length,
    repliesAfterParentDeletion: repliesAfterParentDelete.length,
    otherReplyUnchangedAfterOwnDeletion: repliesAfterOwnDelete.length === 1,
    failedInsertAndRetryReloaded: true,
    emptyThreadRemovedAfterLastReplyDeletion: true,
    publicRootCount: firstPage.count,
    publicPages: [firstPage.data.length, lastPage.data.length],
  }));
  console.log("PASS candidate: count/order, default INSERT, RPC checks, preserved reply, rejected request and retry");
}

const browserClient = String.raw`
window.fn_sendFB = () => {};
window.supabase = {
  createClient() {
    return {
      rpc: async () => ({ error: true }),
      from() {
        const query = new URLSearchParams();
        const sorts = [];
        return {
          select(columns) { query.set("select", columns.replaceAll(" ", "")); return this; },
          is(field) { query.set(field, "is.null"); return this; },
          in(field, values) { query.set(field, "in.(" + values.join(",") + ")"); return this; },
          order(field, options) { sorts.push(field + (options.ascending ? ".asc" : ".desc")); return this; },
          range(start, end) { query.set("offset", start); query.set("limit", end - start + 1); return this; },
          insert: async () => ({ error: true }),
          then(resolve, reject) {
            query.set("order", sorts.join(","));
            return fetch("/fixture/comments?" + query).then((res) => res.json()).then(resolve, reject);
          },
        };
      },
    };
  },
};
`;

function preview() {
  const { files, commentJs, manifest } = readCandidate();
  assert.equal(manifest.candidateSha256, process.env.SGT_QA_TESTED_CANDIDATE,
    "Preview files must match the candidate that passed this run");
  const html = files.get("_includes/comment_section_ko.html").toString("utf8")
    .replace("{% include comment_list.html %}", files.get("_includes/comment_list.html").toString("utf8"));
  const page = '<!doctype html><html lang="ko"><meta charset="utf-8"><title>상견례 합성 댓글 검증</title>'
    + '<meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<meta name="sgt-qa-candidate" content="' + manifest.candidateSha256 + '">'
    + '<link rel="stylesheet" href="/comment.css"><script defer src="/local-client.js"></script>'
    + '<script defer src="/comment.js"></script><main><p>읽기 전용 합성 검증</p>' + html + "</main>";
  const assets = new Map([
    ["/", ["text/html; charset=utf-8", page]],
    ["/candidate.json", ["application/json; charset=utf-8", JSON.stringify(manifest)]],
    ["/comment.js", ["text/javascript; charset=utf-8", commentJs]],
    ["/local-client.js", ["text/javascript; charset=utf-8", browserClient]],
    ["/comment.css", ["text/css; charset=utf-8", files.get("static/css/comment.css")]],
  ]);
  const csp = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';"
    + " connect-src 'self'; img-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";

  http.createServer((req, res) => {
    res.setHeader("Content-Security-Policy", csp);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-SGT-QA-Candidate", manifest.candidateSha256);
    if (req.method !== "GET") return res.writeHead(405).end();
    const url = new URL(req.url, "http://127.0.0.1");
    const asset = assets.get(url.pathname);
    if (asset) return res.writeHead(200, { "Content-Type": asset[0] }).end(asset[1]);
    if (url.pathname !== "/fixture/comments") return res.writeHead(404).end();

    const query = url.searchParams;
    if (query.get("select") !== candidateFields
        || [...query.keys()].some((key) => !["select", "parent_id", "order", "limit", "offset"].includes(key))) {
      return res.writeHead(400).end();
    }
    try {
      const result = request("/sgt_comments?" + query);
      const ok = result.status === 200 || result.status === 206;
      const output = JSON.stringify({ data: ok ? result.data : null, count: result.count, error: !ok });
      return res.writeHead(ok ? 200 : result.status, { "Content-Type": "application/json" }).end(output);
    } catch {
      return res.writeHead(502, { "Content-Type": "application/json" }).end('{"error":true}');
    }
  }).listen(4178, "127.0.0.1", () => console.log("Synthetic read-only preview on http://127.0.0.1:4178/"));
}

if (mode === "baseline") runBaseline();
else if (mode === "candidate") runCandidate();
else if (mode === "preview") preview();
else throw new Error("Expected baseline, candidate, or preview");
