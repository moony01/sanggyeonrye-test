// Run against a local Jekyll build. No external assets, accounts or API calls.
// npm install --prefix tests/runtime/link-deps --ignore-scripts --no-save --no-package-lock jsdom@26.1.0 @testing-library/dom@10.4.1 @testing-library/user-event@14.6.1
// FACE_CLIENT=/path/to/home/_site/static/js/moony-face-results.js NODE_PATH=tests/runtime/link-deps/node_modules node --test tests/face-results.test.js tests/result-link-dom.cjs
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const { join } = require("node:path");
const test = require("node:test");
const { Script } = require("node:vm");
const { JSDOM } = require("jsdom");
const { within } = require("@testing-library/dom");
const { userEvent } = require("@testing-library/user-event");

const read = path => readFileSync(join(__dirname, "../_site", path), "utf8");
const names = {
  ko: "내 정보에서 보기", en: "View in My profile", ja: "マイページで見る",
  zh: "在个人资料中查看", vi: "Xem trong hồ sơ", id: "Lihat di profil saya",
};
const profile = "/auth/profile#test-results";
const tick = () => new Promise(resolve => setImmediate(resolve));

test("the six release documents load the real model scripts, versioned assets and existing comment client", () => {
  const scripts = ["app.js", "result-save.js", "comment.js"].map(file => "static/js/" + file);
  const assets = [...scripts, "static/css/main.css"];
  const digests = assets.map(path => createHash("sha256").update(read(path)).digest("hex").slice(0, 12));
  const sharedDigest = createHash("sha256").update(readFileSync(process.env.FACE_CLIENT)).digest("hex").slice(0, 12);
  assert.equal(digests[2], "e6eacdcb4588");
  for (const lang of Object.keys(names)) {
    const html = read((lang === "ko" ? "" : lang + "/") + "index.html");
    assert.ok(html.includes('<html lang="' + lang + '">'));
    assert.ok(html.includes('/@tensorflow/tfjs@latest/dist/tf.min.js'));
    assert.ok(html.includes('/@teachablemachine/image@latest/dist/teachablemachine-image.min.js'));
    const auth = html.indexOf('src="/auth/sgt.js"');
    const shared = html.indexOf('src="/static/js/moony-face-results.js?v=' + sharedDigest + '"');
    assert.ok(auth > 0 && shared > auth && shared < html.indexOf(scripts[1]));
    assets.forEach((asset, i) => assert.ok(html.includes(asset + "?v=" + digests[i] + '"')));
    assert.ok(!html.includes("?fixture"));
  }
  assert.ok(!read("404.html").includes("moony-face-results.js"));
  assert.ok(read("pwabuilder-sw.js").includes('pathname.startsWith("/auth/")'));
});

for (const [lang, name] of Object.entries(names)) {
  test(lang + " built result links once, is keyboard accessible and clears on logout", async t => {
    const prefix = lang === "ko" ? "" : lang + "/";
    const url = "http://127.0.0.1/sanggyeonrye-test/" + prefix;
    const dom = new JSDOM(read(prefix + "index.html"), { url, runScripts: "outside-only" });
    const w = dom.window;
    t.after(() => w.close());
    const doc = w.document;
    const user = userEvent.setup({ document: doc });
    const style = doc.createElement("style");
    style.textContent = read("static/css/common.css") + read("static/css/main.css") + read("static/css/comment.css");
    doc.head.append(style);

    let clear, outcome = "saved", id = 0;
    w.MoonyFaceResults = {
      createCompletionId: () => String(++id),
      onClear(fn) { clear = fn; },
      resume: async () => null,
      discard() {},
      save: async () => ({ status: outcome }),
    };
    for (const file of ["app", "result-save"]) {
      const path = "static/js/" + file + ".js";
      assert.ok(doc.querySelector('script[src^="/sanggyeonrye-test/' + path + '"]'));
      new Script(read(path), { filename: path }).runInContext(dom.getInternalVMContext());
    }
    await new Promise(resolve => w.addEventListener("load", resolve, { once: true }));
    const status = doc.getElementById("result-save-status");
    const controls = doc.querySelector(".result-actions");
    const links = () => doc.querySelectorAll('#result-area a[href="' + profile + '"]');
    assert.equal(status.getAttribute("role"), "status");
    assert.equal(status.parentElement.previousElementSibling, doc.querySelector(".result-agency-ranking"));
    assert.equal(status.parentElement.nextElementSibling, controls);
    assert.equal(links().length, 0);
    doc.querySelector(".file-upload-content").style.display = "block";
    doc.getElementById("result-area").style.display = "block";
    const complete = async () => {
      w.SgtResultSave.begin();
      w.currentPredictions = [{ agency: "reject", percent: 76 }, { agency: "freepass", percent: 24 }];
      w.renderSgtResult(true);
      w.SgtResultSave.complete();
      assert.equal(links().length, 0, "no old link while saving");
      await tick();
    };
    await complete();
    assert.equal(links().length, 1);
    await complete();
    assert.equal(links().length, 1);
    const link = within(controls).getByRole("link", { name });
    assert.ok(status.firstChild.textContent.trim());
    assert.equal(status.parentElement.querySelector("a"), null);
    assert.equal(controls.firstElementChild, link);
    assert.equal(link.nextElementSibling, doc.querySelector(".try-again-btn"));
    assert.equal(link.getAttribute("href"), profile);
    assert.equal(link.target, "");
    assert.equal(link.tabIndex, 0);
    assert.equal(w.location.href, url);

    status.focus();
    await user.tab();
    assert.equal(doc.activeElement, link);
    let destination;
    link.addEventListener("click", event => {
      assert.equal(event.defaultPrevented, false);
      event.preventDefault(); // Record the native activation without leaving the test document.
      destination = event.currentTarget.href;
    });
    await user.keyboard("{Enter}");
    assert.equal(destination, new URL(profile, url).href);
    await user.tab();
    assert.equal(doc.activeElement, doc.querySelector(".try-again-btn"));
    await user.tab({ shift: true });
    assert.equal(doc.activeElement, link);

    outcome = "failed";
    await complete();
    assert.equal(links().length, 0);
    outcome = "saved";
    await user.click(doc.getElementById("result-save-action"));
    assert.equal(links().length, 1);
    clear();
    assert.equal(links().length, 0);
  });

}

// Use the release scripts with a synthetic member and in-memory comment list.
// No login provider or data service is contacted.
const app = "sanggyeonrye-test";
const member = { user: { id: "00000000-0000-4000-8000-000000000001" }, nickname: "Member" };
const guest = { user: null };
const returnId = "00000000-0000-4000-8000-000000000002";

async function comments(t, session, prior) {
  const dom = new JSDOM(read("index.html"), {
    url: "https://example.test/" + app + "/", runScripts: "outside-only", pretendToBeVisual: true,
  });
  const w = dom.window;
  t.after(() => w.close());
  const doc = w.document;
  doc.hasFocus = () => true;
  w.scrollBy = w.scrollTo = () => {};
  w.requestAnimationFrame = fn => queueMicrotask(fn);
  const original = { id: 1, parent_id: null, content: "Existing", nickname: "Author",
    mine: false, created_at: "2026-01-02T03:00:00Z" };
  const rows = [original], writes = [], loads = [], posts = [];
  const login = detail => w.dispatchEvent(new w.CustomEvent("moony:before-login", {
    cancelable: true, detail: { ...detail, returnId, expires: Date.now() + 60000 },
  }));
  if (prior) for (const key of ["sgt.login.return.v1", "sgt.comment.draft.v1"]) {
    const item = prior.sessionStorage.getItem(key);
    if (item) w.sessionStorage.setItem(key, item);
  }
  w.MoonyAuth = {
    subscribe: () => () => {},
    session: async () => session,
    login,
    consumeLoginReturn: async () => ({ loginCompleted: !!session.user, loginCancelled: !session.user }),
    async comment(id, operation, args) {
      if (id !== app) throw Error("wrong app");
      if (operation === "list") {
        loads.push(args);
        const comments = rows.filter(r => !r.parent_id);
        return { comments, replies: rows.filter(r => r.parent_id), page: 1, count: comments.length };
      }
      writes.push({ operation, ...args });
      const row = { ...args, id: rows.length+1, mine: true, created_at: original.created_at };
      rows.push(row);
      return row;
    },
  };
  // Run the real face client with a guest/member session and count every non-session request.
  Object.assign(w, { TextEncoder, TextDecoder, AbortSignal });
  w.fetch = async (path, options) => {
    if (path !== "/auth/session" || options.body) posts.push(path);
    return Response.json(session, { headers: { "X-Moony-Session": "test" } });
  };
  const run = (code, filename) => new Script(code, { filename }).runInContext(dom.getInternalVMContext());
  run(readFileSync(process.env.FACE_CLIENT, "utf8"), "moony-face-results.js");
  for (const file of ["app", "result-save", "comment"]) run(read("static/js/" + file + ".js"), file);
  await new Promise(resolve => w.addEventListener("load", resolve, { once: true }));
  await tick();
  assert.ok(loads.length);
  assert.equal(doc.querySelector("#comment-1 .cmt-text").textContent, original.content);
  assert.equal(doc.querySelector("#comment-1 .btn-more"), null);
  return { w, doc, posts, rows, writes, login, field: doc.getElementById("cmt-content"),
    reply: () => w.startReply(1, doc.querySelector("#comment-1 .btn-reply")) };
}

for (const intent of ["header", "comment"]) for (const session of [guest, member]) {
  const outcome = session.user ? "login" : "cancel";
  test("built " + intent + " " + outcome + " returns without saving or posting a draft", async t => {
    const first = await comments(t, guest);
    const { w, doc, field } = first;
    doc.getElementById("result-area").style.display = "block";
    w.currentPredictions = [{ agency: "reject", percent: 76 }, { agency: "freepass", percent: 24 }];
    w.renderSgtResult(true);
    doc.getElementById("face-image").src = "data:image/png;base64,synthetic";
    w.SgtResultSave.complete();
    await tick();
    assert.equal(doc.getElementById("result-save-action").hidden, false);
    if (intent === "header") first.login({ app, lang: "ko" });
    else {
      field.value = "root draft";
      first.reply();
      field.value = "reply draft";
      await w.postComment();
    }
    assert.doesNotMatch(JSON.stringify(w.sessionStorage), /data:image|synthetic/);
    w.dispatchEvent(new w.Event("pagehide"));
    const after = await comments(t, session, w);
    assert.equal(after.doc.getElementById("result-title").textContent, "문전박대상");
    assert.equal(after.doc.getElementById("result-percent").textContent, "76%");
    assert.equal(after.doc.getElementById("face-image").hasAttribute("src"), false);
    assert.equal(after.doc.querySelector(".result-profile-link"), null);
    if (intent === "comment") {
      assert.equal(after.field.value, "reply draft");
      assert.equal(after.doc.getElementById("reply-indicator").style.display, "flex");
      after.w.cancelReply();
      assert.equal(after.field.value, "root draft");
    }
    assert.deepEqual([...first.writes, ...after.writes], []);
    assert.deepEqual([...first.posts, ...after.posts], []);
    t.diagnostic(JSON.stringify({intent, outcome, resultPosts: 0, commentWrites: 0, photoTransferred: false}));
  });
}

test("built member comments and replies retain the existing author and content", async t => {
  const { w, field, reply, doc, writes, rows, posts } = await comments(t, member);
  const before = { ...rows[0] };
  field.value = "root";
  await w.postComment();
  reply();
  field.value = "reply";
  await w.postComment();
  assert.deepEqual(writes, [
    { operation: "create", content: "root", nickname: member.nickname, parent_id: null },
    { operation: "create", content: "reply", nickname: member.nickname, parent_id: 1 },
  ]);
  assert.deepEqual(rows[0], before);
  assert.equal(doc.querySelector("#comment-1 .btn-more"), null);
  assert.equal(doc.querySelector("#comment-2 .cmt-text").textContent, "root");
  assert.equal(doc.querySelector("#comment-3 .cmt-text").textContent, "reply");
  assert.equal(doc.querySelectorAll(".btn-more").length, 2);
  assert.deepEqual(posts, []);
  t.diagnostic(JSON.stringify({existingRows: 1, preserved: 1, ownerChanges: 0, creates: 2, resultPosts: 0}));
});
