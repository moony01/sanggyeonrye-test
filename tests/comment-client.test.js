const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { syntheticCommentJs } = require("./emergency-comment-candidate");

const appSource = syntheticCommentJs(
  fs.readFileSync(require.resolve("../static/js/comment.js"), "utf8"),
);

const guest = { user: null };
const member = { user: { id: "20000000-0000-0000-0000-000000000001" }, nickname: "Fixture" };
const other = { user: { id: "20000000-0000-0000-0000-000000000002" }, nickname: "Other" };
const comment = {
  id: 31,
  mine: true,
  content: "Public",
  nickname: "Fixture",
  created_at: "2026-01-01T00:00Z",
};
const page = { comments: [comment], replies: [], page: 1, count: 1 };
const tick = () => new Promise((resolve) => setImmediate(resolve));

function loadCommentClient(session = guest, storage = new Map(), lang = "en") {
  const events = new Map(),
    writes = [],
    reads = [],
    logins = [];
  const auth = {
    session: async () => session,
    subscribe(fn) {
      this.notify = fn;
      return () => {};
    },
    login: async (data) => logins.push(data),
    comment: async (app, op, args) => {
      assert.equal(app, "sanggyeonrye-test");
      if (op === "list") {
        reads.push(args);
        return page;
      }
      writes.push([op, JSON.parse(JSON.stringify(args))]);
      return { id: args.id || 32 };
    },
  };
  const nodes = new Map();
  const alerts = [];
  const prompts = [];
  const listeners = new Map();
  const node = (id) => {
    if (!nodes.has(id)) {
      nodes.set(id, {
        value: "",
        innerHTML: "",
        textContent: "",
        hidden: true,
        style: {},
        classList: { toggle() {} },
        closest() {
          return null;
        },
        before() {},
        focus() {},
        replaceChildren() {},
        querySelector: node,
        setAttribute(k, v) { this[k] = String(v); },
        removeAttribute(k) { delete this[k]; },
        setSelectionRange(start, end, direction) {
          Object.assign(this, { selectionStart: start, selectionEnd: end, selectionDirection: direction });
        },
        addEventListener(type, fn) { this["on" + type] = fn; },
        getBoundingClientRect: () => ({ top: 0, bottom: 15 }),
        scrollIntoView() {},
      });
    }
    return nodes.get(id);
  };
  const context = vm.createContext({
    window: {
      MoonyAuth: auth,
      location: { pathname: "/sanggyeonrye-test/" + (lang === "ko" ? "" : lang + "/") },
      innerHeight: 680,
      scrollY: 88,
      scrollTo() {},
      scrollBy() {},
      sessionStorage: {
        getItem: (k) => storage.get(k),
        setItem: (k, v) => storage.set(k, v),
        removeItem: (k) => storage.delete(k),
      },
      addEventListener(type, fn) {
        events.set(type, fn);
      },
    },
    document: {
      addEventListener(type, listener) {
        listeners.set(type, listener);
      },
      getElementById: node,
      documentElement: { lang },
      visibilityState: "visible",
      querySelectorAll: () => [],
      querySelector: (s) => (s === ".comment-form-container" ? node("form") : null),
      readyState: "loading",
      activeElement: node("active"),
    },
    alert: (message) => alerts.push(message),
    prompt: () => prompts.shift(),
    confirm: () => prompts.shift(),
    requestAnimationFrame: (fn) => fn(),
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(appSource, context);
  async function ready() {
    listeners.get("DOMContentLoaded")();
    await tick();
  }
  function fill() {
    node("cmt-content").value = " Draft ";
  }
  return { context, node, alerts, prompts, listeners, auth, events, writes, reads, logins, ready, fill };
}

test("anonymous and incomplete verification read but cannot post, edit or delete", async () => {
  for (const stage of [
    "anonymous",
    "missing",
    "unverified",
    "collision",
    "cancelled",
    "denied",
    "expired",
    "revoked",
  ]) {
    const h = loadCommentClient({ user: null, stage });
    await h.ready();
    assert.match(h.node("comment-list").innerHTML, /Public/);
    assert.doesNotMatch(h.node("comment-list").innerHTML, /handleEdit|handleDelete/);
    assert.equal(h.node("cmt-nickname").hidden, true);
    h.fill();
    await h.context.postComment();
    await h.context.handleDelete(31);
    await h.context.handleEdit(31, "old");
    assert.equal(h.writes.length, 0);
  }
});

test("explicit root, reply, edit and delete actions send no password, result or uid", async () => {
  const h = loadCommentClient(member);
  await h.ready();
  assert.equal(h.node("cmt-nickname").hidden, false);
  assert.equal(h.writes.length, 0);
  h.fill();
  await h.context.postComment();
  h.fill();
  vm.runInContext("replyingToId = 31", h.context);
  await h.context.postComment();
  h.prompts.push(null, "x".repeat(501), " Changed ", false, true);
  for (let i = 0; i < 3; i++) await h.context.handleEdit(31, "old");
  await h.context.handleDelete(31);
  await h.context.handleDelete(31);
  assert.deepEqual(h.writes, [
    ["create", { nickname: "Fixture", content: "Draft", parent_id: null }],
    ["create", { nickname: "Fixture", content: "Draft", parent_id: 31 }],
    ["update", { id: 31, content: "Changed" }],
    ["delete", { id: 31 }],
  ]);
});

test("all six locales skip the read-only profile name and accept content alone", async () => {
  for (const lang of ["ko", "en", "ja", "zh", "vi", "id"]) {
    const session = { ...member, nickname: "  " + "🌊".repeat(20) + "  " };
    const h = returnClient(session, new Map(), lang);
    await h.ready();
    assert.equal(h.doc.activeElement, h.doc.body);
    assert.equal(h.context.window.scrollY, 0);
    assert.equal(h.node("cmt-nickname").value, session.nickname.trim(), "profile not filled");
    assert.equal(h.node("cmt-nickname").hidden, false);
    h.fill();
    await h.context.postComment();
    assert.deepEqual(h.writes, [["create", { nickname: session.nickname.trim(), content: "Draft", parent_id: null }]]);
    assert.equal(h.node("cmt-nickname").value, session.nickname.trim());
    assert.equal(h.node("cmt-content").value, "");
    const built = process.env.SGT_BUILT_SITE;
    const file = built ? path.join(built, lang === "ko" ? "" : lang, "index.html")
      : path.join(__dirname, "../_includes/comment_section_" + lang + ".html");
    const html = fs.readFileSync(file, "utf8");
    const field = html.match(/<input\b[^>]*id="cmt-nickname"[^>]*>/)?.[0];
    assert.match(field, /\breadonly\b/);
    assert.match(field, /tabindex="-1"/);
    assert.match(field, /aria-label="[^"]+"/);
    assert.doesNotMatch(field, /\bdisabled\b|\bplaceholder=/);
    assert.match(html, /<label for="cmt-content">[^<]+<\/label>/);
    if (built) assert.ok(fs.readFileSync(path.join(built, "static/js/comment.js"), "utf8") === appSource);
  }
});

test("only a valid top-level nickname can create, even if a field or nested user is forged", async () => {
  for (const invalid of [undefined, null, "", " \t ", 42, "🌊".repeat(21), "two\nlines"]) {
    const h = returnClient({ user: { ...member.user, nickname: "Nested" }, nickname: invalid }, new Map());
    await h.ready();
    assert.ok(h.row(31), "public thread must remain available");
    assert.ok(h.button(31, "btn-more"), "owner rights do not depend on the display name");
    h.context.startReply(31, h.button(31, "btn-reply"));
    assert.equal(h.doc.activeElement, h.node("cmt-content"));
    assert.equal(h.node("comment-login-message").hidden, false);
    assert.match(h.node("comment-login-message").textContent, /ニックネーム/);
    assert.equal(h.node("cmt-nickname").hidden, true);
    h.node("cmt-nickname").value = "Forged";
    h.fill();
    await h.context.postComment();
    assert.equal(h.writes.length, 0);
    assert.equal(vm.runInContext("replyingToId", h.context), 31);
  }
  const h = returnClient(member, new Map());
  await h.ready();
  h.node("cmt-nickname").value = "Forged";
  h.fill();
  await h.context.postComment();
  assert.equal(h.writes[0][1].nickname, member.nickname);
});

test("same profile rename keeps the parent, content and focus without rewriting history", async () => {
  const h = returnClient(member, new Map());
  await h.ready();
  h.context.startReply(31, h.button(31, "btn-reply"));
  h.fill();
  const editor = h.node("cmt-content");
  const oldRow = h.row(31);
  const updated = { ...member, nickname: "Updated" };
  h.auth.session = async () => updated;
  await h.auth.notify(updated);
  await h.auth.notify({ ...updated, provider: "linked" });
  assert.equal(h.node("cmt-nickname").value, updated.nickname);
  assert.equal(h.row(31), oldRow);
  assert.equal(h.doc.activeElement, editor);
  assert.equal(editor.value, " Draft ");
  assert.match(h.node("reply-indicator").innerHTML, /Fixture/);
  assert.doesNotMatch(h.context.renderSingleComment(comment), /Updated/);
  assert.equal(h.writes.length, 0);
  await h.context.postComment();
  assert.deepEqual(h.writes, [["create", { nickname: updated.nickname, content: "Draft", parent_id: 31 }]]);
  assert.equal(h.node("cmt-nickname").value, updated.nickname);
  h.prompts.push("Edited");
  await h.context.handleEdit(31, "Before");
  assert.deepEqual(h.writes[1], ["update", { id: 31, content: "Edited" }]);
});

test("a delayed verification cannot replace a newer profile or send an obsolete name", async () => {
  const h = returnClient(member, new Map());
  await h.ready();
  h.fill();
  const deferred = Promise.withResolvers();
  h.auth.session = () => deferred.promise;
  const posting = h.context.postComment();
  const current = { ...member, nickname: "Updated" };
  await h.auth.notify(current);
  deferred.resolve(member);
  await posting;
  assert.equal(h.node("cmt-nickname").value, current.nickname);
  assert.equal(h.node("cmt-content").value, " Draft ");
  assert.equal(h.writes.length, 0);
  h.auth.session = async () => ({ ...member, nickname: null });
  await h.context.postComment();
  assert.equal(h.writes.length, 0);
  assert.equal(h.node("cmt-nickname").value, "");
  assert.equal(h.node("cmt-nickname").hidden, true);
  h.auth.session = async () => current;
  await h.auth.notify(current);
  assert.equal(h.node("cmt-content").value, " Draft ");
  assert.equal(h.writes.length, 0);
  await h.context.postComment();
  assert.equal(h.writes[0][1].nickname, current.nickname);
});

test("logout, hidden account switches and late responses leave no former profile or draft", async () => {
  for (const step of ["logout", "switch", "hidden", "expired", "relogin"]) {
    const h = returnClient(member, new Map());
    await h.ready();
    h.context.startReply(31, h.button(31, "btn-reply"));
    h.fill();
    const stale = Promise.withResolvers();
    h.auth.session = () => stale.promise;
    h.events.get("focus")();
    if (step === "hidden") {
      h.doc.visibilityState = "hidden";
      h.listeners.get("visibilitychange")();
    }
    if (step === "expired") stale.resolve(guest);
    else await h.auth.notify(step === "switch" || step === "hidden" ? other : guest);
    if (step === "relogin") await h.auth.notify(member);
    stale.resolve(member);
    await tick();
    const expected = step === "switch" ? other.nickname : step === "relogin" ? member.nickname : "";
    assert.equal(h.node("cmt-nickname").value, expected, step);
    assert.equal(h.node("cmt-content").value, "", step);
    assert.equal(vm.runInContext("replyingToId", h.context), null, step);
    assert.equal(h.writes.length, 0);
  }
});

test("an unset nickname never replays a login reply when the profile is set later", async () => {
  const h = returnClient({ ...member, nickname: null }, await throughHeader());
  await h.ready();
  assert.equal(h.doc.activeElement, h.row(31));
  assert.equal(h.checks, 0);
  await h.auth.notify(member);
  assert.equal(h.doc.activeElement, h.row(31));
  assert.equal(h.node("cmt-nickname").value, member.nickname);
  assert.equal(vm.runInContext("replyingToId", h.context), null);
  h.context.startReply(31, h.button(31, "btn-reply"));
  assert.equal(h.doc.activeElement, h.node("cmt-content"));
  assert.equal(h.writes.length, 0);
});

test("the write label focuses only on activation and profile changes never trigger it", async () => {
  const h = returnClient(member, new Map());
  let activate;
  const query = h.doc.querySelector;
  h.doc.querySelector = (selector) => selector.includes('label[for="cmt-content"]')
    ? { addEventListener: (type, fn) => { if (type === "click") activate = fn; } }
    : query(selector);
  await h.ready();
  await h.auth.notify({ ...member, nickname: "Changed" });
  assert.equal(h.doc.activeElement, h.doc.body);
  assert.equal(typeof activate, "function", "no explicit write handler");
  activate({ preventDefault() {} });
  assert.equal(h.doc.activeElement, h.node("cmt-content"));
  assert.equal(h.writes.length, 0);
});

test("an unset profile observed during a delayed list cannot revive an old reply", async () => {
  const h = returnClient({ ...member, nickname: null }, await throughHeader());
  const pending = Promise.withResolvers();
  h.auth.comment = () => pending.promise;
  await h.ready();
  await h.auth.notify(member);
  pending.resolve(page);
  await tick();
  assert.equal(h.checks, 0, "profile setup revived a pending reply");
  assert.equal(h.doc.activeElement, h.row(31));
  assert.equal(h.writes.length, 0);
});

test("a delayed create does not clear a newer draft or its selected parent after rename", async () => {
  const h = returnClient(member, new Map());
  await h.ready();
  const pending = Promise.withResolvers();
  const commentRequest = h.auth.comment;
  h.auth.comment = (app, op, args) => op === "list" ? commentRequest(app, op, args) : pending.promise;
  h.fill();
  const posting = h.context.postComment();
  await tick();
  await h.auth.notify({ ...member, nickname: "Updated" });
  h.context.startReply(31, h.button(31, "btn-reply"));
  h.node("cmt-content").value = "New draft";
  pending.resolve({ id: 65 });
  await posting;
  assert.equal(h.node("cmt-nickname").value, "Updated");
  assert.ok(h.node("cmt-content").value === "New draft", "late response erased a newer draft");
  assert.equal(vm.runInContext("replyingToId", h.context), 31);
});

test("tab revalidation never undoes a newer scroll or focus choice", async () => {
  const h = returnClient(member, new Map());
  await h.ready();
  h.doc.querySelectorAll = (s) => s === ".comment-item" ? [h.row(31)] : [];
  h.context.window.scrollY = 1290;
  const pending = Promise.withResolvers();
  h.auth.comment = () => pending.promise;
  h.events.get("focus")();
  await tick();
  h.listeners.get("wheel")({ target: h.doc.body });
  h.context.window.scrollY = 510;
  h.select(h.node("cmt-content"));
  pending.resolve(page);
  await tick();
  assert.equal(h.context.window.scrollY, 510, "late refresh moved the user");
  assert.equal(h.doc.activeElement, h.node("cmt-content"));
  assert.equal(h.writes.length, 0);
});

test("late session and list cannot restore old account controls or drafts", async () => {
  const h = loadCommentClient(member);
  await h.ready();
  assert.match(h.node("comment-list").innerHTML, /handleEdit/);
  const late = Promise.withResolvers();
  h.auth.comment = async () => late.promise;
  const reading = h.context.fetchComments();
  h.fill();
  h.auth.session = async () => other;
  h.auth.notify(other);
  assert.equal(h.node("cmt-content").value, "");
  assert.doesNotMatch(h.node("comment-list").innerHTML, /handleEdit/);
  h.auth.session = async () => guest;
  h.auth.notify(guest);
  late.resolve(page);
  await reading;
  await tick();
  assert.equal(h.node("cmt-nickname").hidden, true);
  assert.doesNotMatch(h.node("comment-list").innerHTML, /handleEdit/);
  const stale = Promise.withResolvers();
  h.auth.session = () => stale.promise;
  h.events.get("focus")();
  h.auth.session = async () => guest;
  h.listeners.get("visibilitychange")();
  stale.resolve(member);
  await tick();
  assert.equal(h.node("cmt-nickname").hidden, true);
  assert.equal(h.writes.length, 0);
});

test("revalidate before writing and on bfcache restore; clear when leaving", async () => {
  const h = loadCommentClient(member);
  await h.ready();
  h.fill();
  h.auth.session = async () => other;
  await h.context.postComment();
  assert.equal(h.writes.length, 0);
  h.events.get("pagehide")();
  assert.equal(h.node("cmt-nickname").hidden, true);
  h.auth.session = async () => {
    throw new Error("offline");
  };
  h.events.get("pageshow")({ persisted: true });
  await tick();
  assert.equal(h.node("cmt-nickname").hidden, true);
  assert.match(h.node("comment-list").innerHTML, /Public/);
  assert.doesNotMatch(h.node("comment-list").innerHTML, /handleEdit/);
});

test("failed writes never retry and late success cannot erase another member's draft", async () => {
  const h = loadCommentClient(member);
  await h.ready();
  const original = h.auth.comment;
  let attempts = 0;
  const deferred = Promise.withResolvers();
  h.auth.comment = async (app, op, args) => {
    if (op === "list") return original(app, op, args);
    attempts++;
    return deferred.promise;
  };
  h.fill();
  const first = h.context.postComment();
  await tick();
  h.auth.session = async () => other;
  h.auth.notify(other);
  await tick();
  h.node("cmt-content").value = "Next";
  deferred.resolve({ id: 42 });
  await first;
  assert.equal(h.node("cmt-content").value, "Next");
  h.auth.comment = async (app, op, args) => {
    if (op === "list") return original(app, op, args);
    attempts++;
    throw new Error("Rejected");
  };
  await h.context.postComment();
  await tick();
  assert.equal(attempts, 2);
});

test("list failure preserves public data, retries and clamps a removed last page", async () => {
  const h = loadCommentClient();
  await h.ready();
  h.auth.comment = async () => {
    throw new Error("offline");
  };
  await h.context.fetchComments(2);
  assert.equal(h.node("comment-read-error").hidden, false);
  assert.match(h.node("comment-list").innerHTML, /Public/);
  h.auth.comment = async (_app, op, args) => {
    assert.equal(op, "list");
    assert.equal(args.page, 2);
    return page;
  };
  await h.node("comment-read-retry").onclick();
  assert.equal(h.node("comment-read-error").hidden, true);
  assert.equal(vm.runInContext("currentCommentPage", h.context), 1);
});

test("tombstone and foreign rows hide management; own reply keeps a menu", async () => {
  const h = loadCommentClient(member);
  await h.ready();
  h.context.renderComments(
    [
      { ...comment, id: 1, deleted_at: "now", nickname: "Obsolete" },
      { ...comment, id: 2, mine: false },
    ],
    [{ ...comment, id: 3, parent_id: 1, content: "<script>" }],
  );
  const html = h.node("comment-list").innerHTML;
  assert.match(html, /This comment was deleted/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /handleDelete\(3\)/);
  assert.doesNotMatch(html, /Obsolete|handleDelete\([12]\)|startReply\(1,/);
});

test("all six comment pages load local body spacing even when normalize is blocked", () => {
  const read = (file) => fs.readFileSync(require.resolve("../" + file), "utf8");
  const layout = read("_layouts/default.html");
  for (const lang of ["ko", "en", "ja", "zh", "vi", "id"]) {
    const page = read(lang === "ko" ? "index.html" : lang + "/index.html");
    assert.match(page, /^layout: default$/m);
    assert.match(page, new RegExp("^lang: " + lang + "$", "m"));
    const prefix = lang === "ko" ? "{{ asset_prefix }}" : "../";
    assert.ok(layout.includes('href="' + prefix + 'static/css/common.css"'), lang);
  }

  // The full-width body otherwise starts 8px inside the viewport. Leave vertical margins to the UA/reset.
  const css = read("static/css/common.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const body = css.match(/^body\s*\{([^}]*)\}/m)?.[1] || "";
  assert.match(body, /\bwidth:\s*100%\s*;/);
  assert.match(body, /\bmargin-inline:\s*0(?:px)?\s*;/, "full-width body must reset inline margins locally");
  assert.doesNotMatch(body, /\bmargin(?:-block(?:-start|-end)?|-top|-bottom)?\s*:/);
  assert.doesNotMatch(body, /\boverflow(?:-x)?\s*:\s*(?:hidden|clip)/);
});

test("all locales consume tab return once, without credentials, drafts or automatic writes", async () => {
  for (const lang of ["ko", "en", "ja", "zh", "vi", "id"]) {
    const storage = new Map();
    const h = loadCommentClient(guest, storage, lang);
    await h.ready();
    const section = fs.readFileSync(
      require.resolve("../_includes/comment_section_" + lang + ".html"),
      "utf8",
    );
    assert.ok(!/cmt-password|cmt-facetype/.test(section));
    h.fill();
    h.context.window.snapshotSgtResult = () => ({ scores: [63, 37], male: true, detail: false });
    vm.runInContext("currentCommentPage = 2", h.context);
    h.events.get("moony:before-login")();
    assert.equal(storage.size, 1);
    assert.ok(!/Draft|Fixture|data:|20000000|https?:/.test([...storage.values()].join()));
    const back = loadCommentClient(member, storage, lang);
    let restored = 0;
    back.context.window.restoreSgtResult = () => {
      restored++;
      return true;
    };
    await back.ready();
    assert.equal(restored, 1);
    assert.equal(back.reads[0].page, 2);
    assert.equal(storage.size, 0);
    assert.equal(back.writes.length, 0);
  }
});

function mountManagementMenus(harness) {
  const { context, node } = harness;
  const menus = [31, 32].map((id) => {
    const attributes = new Map([
      ["aria-controls", "menu-" + id],
      ["aria-expanded", "false"],
    ]);
    const classes = new Set();
    const dropdown = node("menu-" + id);
    dropdown.classList = {
      toggle(name, force) {
        if (force) classes.add(name);
        else classes.delete(name);
      },
      remove(name) {
        classes.delete(name);
      },
      contains(name) {
        return classes.has(name);
      },
    };
    const container = {
      querySelector(selector) {
        assert.equal(selector, '.btn-more[aria-expanded="true"]');
        return attributes.get("aria-expanded") === "true" ? trigger : null;
      },
    };
    const menuItem = { closest: () => container };
    const trigger = {
      getAttribute: (name) => attributes.get(name),
      setAttribute: (name, value) => attributes.set(name, value),
      closest: () => container,
      focus() {
        context.document.activeElement = trigger;
      },
    };
    return { trigger, dropdown, menuItem };
  });
  context.document.querySelectorAll = (selector) => {
    assert.equal(selector, '.btn-more[aria-expanded="true"]');
    return menus
      .map(({ trigger }) => trigger)
      .filter((trigger) => trigger.getAttribute("aria-expanded") === "true");
  };
  return menus;
}

function assertMenu(menu, open) {
  assert.equal(menu.trigger.getAttribute("aria-expanded"), String(open));
  assert.equal(menu.dropdown.classList.contains("show"), open);
}

test("root and reply render collapsed controls and Escape restores the exact trigger", () => {
  const harness = loadCommentClient();
  const { context, listeners } = harness;
  const [root, reply] = mountManagementMenus(harness);
  vm.runInContext("memberId = 'fixture'", context);
  const comment = {
    mine: true,
    created_at: "2026-01-01T00:00Z",
    nickname: "Fixture",
    content: "Fixture",
  };
  assert.match(
    context.renderSingleComment({ ...comment, id: 31 }),
    /aria-expanded="false" aria-controls="menu-31"/,
  );
  assert.match(
    context.renderSingleComment({ ...comment, id: 32 }, true),
    /aria-expanded="false" aria-controls="menu-32"/,
  );
  assert.ok(listeners.has("keydown"), "the menu has an Escape dismissal path");

  for (const [menu, target] of [
    [root, root.trigger],
    [reply, reply.menuItem],
  ]) {
    context.toggleMenu({ currentTarget: menu.trigger, stopPropagation() {} });
    assertMenu(menu, true);
    context.document.activeElement = target;
    let prevented = false;
    listeners.get("keydown")({
      key: "Escape",
      target,
      preventDefault() {
        prevented = true;
      },
    });
    assert.ok(prevented);
    assertMenu(menu, false);
    assert.equal(context.document.activeElement, menu.trigger);
  }
});

test("switching, toggling again and an outside click keep expanded state in sync", () => {
  const harness = loadCommentClient();
  const { context, listeners } = harness;
  const [root, reply] = mountManagementMenus(harness);
  const activate = (menu) => context.toggleMenu({ currentTarget: menu.trigger, stopPropagation() {} });
  activate(root);
  assertMenu(root, true);
  activate(reply);
  assertMenu(root, false);
  assertMenu(reply, true);

  listeners.get("click")({ target: reply.menuItem });
  assertMenu(reply, true);
  activate(reply);
  assertMenu(reply, false);

  activate(root);
  const outside = { closest: () => null };
  context.document.activeElement = outside;
  listeners.get("keydown")({
    key: "Escape",
    target: outside,
    preventDefault() {
      assert.fail();
    },
  });
  assertMenu(root, true);
  listeners.get("click")({ target: outside });
  assertMenu(root, false);
  assert.equal(context.document.activeElement, outside);
});

test("reply cancellation returns focus to its own trigger", async () => {
  const { context, node, ready } = loadCommentClient(member);
  await ready();
  const textarea = node("cmt-content");
  const trigger = {
    isConnected: true,
    closest: () => ({ querySelector: () => ({ textContent: "Fixture author" }) }),
    focus() {
      context.document.activeElement = trigger;
    },
  };
  node("comment-31").querySelector = () => trigger;
  textarea.focus = () => {
    context.document.activeElement = textarea;
  };
  context.startReply(31, trigger);
  assert.equal(context.document.activeElement, textarea);
  assert.equal(node("reply-indicator").style.display, "flex");
  context.cancelReply();
  assert.equal(context.document.activeElement, trigger);
  assert.equal(node("reply-indicator").style.display, "none");
});

// Exercise the real result renderer with deterministic classifier output, never an image or model request.
const resultSource = fs.readFileSync(require.resolve("../static/js/app.js"), "utf8");
function resultClient(lang, storage, session = guest) {
  const h = loadCommentClient(session, storage, lang);
  const { context: c, node } = h;
  const route = "/sanggyeonrye-test/" + (lang === "ko" ? "" : lang + "/");
  h.reloads = [];
  c.location = c.window.location = { href: "http://localhost" + route, pathname: route,
    reload() { h.reloads.push(this.pathname); } };
  c.document.getElementById = (id) =>
    ["detail-analysis-btn", "save-image-btn"].includes(id) ? null : node(id);
  const createElement = () => ({
    style: {},
    setAttribute() {},
    children: [],
    append(...children) { this.children.push(...children); },
    appendChild(child) { this.children.push(child); },
    classList: { remove() {}, add() {} },
    replaceChildren() { this.children = []; },
  });
  c.document.createElement = createElement;
  c.document.body = createElement();
  c.document.querySelector = (key) =>
    key === "moony-studio-header" ? null : node(key === ".comment-form-container" ? "form" : key);
  for (const key of [
    "result-title",
    "result-percent",
    "agency-ranking-list",
    "result-artists-list",
    "modal-ranking-list",
  ]) {
    Object.assign(node(key), createElement());
  }
  const modal = node("detail-modal");
  modal.showModal = () => {
    modal.open = true;
  };
  modal.open = false;
  modal.scrollTop = 41;
  const init = h.listeners.get("DOMContentLoaded");
  vm.runInContext(resultSource, c);
  h.listeners.set("DOMContentLoaded", init);
  c.window.restoreSgtResult = c.restoreSgtResult;
  c.window.snapshotSgtResult = c.snapshotSgtResult;
  c.fnLoadDynamicAd = () => {};
  vm.runInContext("langType = document.documentElement.lang;", c);
  return h;
}

const retryLabels = {
  ko: "다른 사진으로 재시도", en: "Retry", ja: "再試行", zh: "重試", vi: "Thử lại", id: "Coba Lagi",
};

test("six result screens have one breakdown, one working localized retry and no retired actions", () => {
  const source = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  const built = process.env.SGT_BUILT_SITE;
  for (const [lang, label] of Object.entries(retryLabels)) {
    const file = lang === "ko" ? "index.html" : lang + "/index.html";
    const template = source(file);
    assert.equal(template.match(/include result-area\.html/g)?.length, 1);
    assert.ok(template.includes('retry="' + label + '"'));
    assert.doesNotMatch(template, /include (?:buy_me_a_coffee|sns_promotion)\.html/);
    const html = built ? fs.readFileSync(path.join(built, file), "utf8")
      : template.replace(/{% include result-area\.html[^%]+%}/,
          source("_includes/result-area.html").replace("{{ include.retry }}", label));
    const removed = /detail-analysis-btn|save-image-btn|bmc-container|sns-promo-container|fnShowDetailModal\(|fnSaveResultImage\(/;
    assert.ok(!removed.test(html), lang + ": retired result action found");
    assert.equal(html.match(/id="agency-ranking-list"/g)?.length, 1);
    assert.equal(html.match(/class="try-again-btn"/g)?.length, 1);
    const actions = html.match(/<div class="result-actions">([\s\S]*?)<\/div>/)?.[1];
    assert.equal(actions?.match(/<button\b/g)?.length, 1);
    assert.match(actions, /onclick="removeUpload\(\)"/);
    assert.ok(actions.includes(">" + label + "<"));
    const h = resultClient(lang, new Map());
    h.context.removeUpload();
    assert.deepEqual(h.reloads, [h.context.location.pathname]);
  }
  if (built) {
    assert.ok(fs.readFileSync(path.join(built, "static/js/app.js"), "utf8") === resultSource,
      "built app.js must match the tested source");
  }
});

test("legacy detail hints cannot reopen the retired dialog or require a removed save button", () => {
  for (const lang of Object.keys(retryLabels)) {
    const h = resultClient(lang, new Map());
    assert.equal(h.context.restoreSgtResult({
      scores: [65, 35], first: "freepass", male: true, detail: true, detailScroll: 41,
    }), true);
    assert.equal(h.node("detail-modal").open, false);
    assert.equal(h.context.document.body.style.overflow, undefined);
    assert.equal(h.node("result-percent").textContent, "65%");
    assert.equal(h.node("agency-ranking-list").children.length, 2);
    assert.deepEqual(Object.keys(h.context.snapshotSgtResult()).sort(), ["first", "male", "scores"]);
    assert.equal(h.writes.length, 0);
  }
});

test("free scores and both ratios survive success, cancellation and logout across all six locales", async () => {
  for (const lang of Object.keys(retryLabels)) {
    for (const isMale of [true, false]) {
      const storage = new Map();
      const h = resultClient(lang, storage);
      await h.ready();
      const first = isMale ? "freepass" : "reject";
      const second = isMale ? "reject" : "freepass";
      h.context.tmImage = { load: async () => ({ predict: async () => [
        { className: second, probability: 0.36 },
        { className: first, probability: 0.64 },
      ] }) };
      await h.context.init(isMale);
      await h.context.predict(isMale);
      const title = h.node("result-title").textContent;
      assert.ok(title);
      h.events.get("moony:before-login")();
      const back = resultClient(lang, storage, isMale ? member : guest);
      await back.ready();
      assert.ok(back.node("result-title").textContent === title);
      assert.ok(back.node("result-percent").textContent === "64%");
      assert.equal(back.node("detail-modal").open, false);
      const ratios = back.node("agency-ranking-list").children;
      assert.deepEqual(ratios.map((r) => r.children[2].textContent), ["64%", "36%"]);
      assert.deepEqual(ratios.map((r) => r.children[1].children[0].style.width), ["64%", "36%"]);
      assert.equal(back.node(".result-image-wrap").style.display, "none");
      back.auth.notify(guest);
      await tick();
      assert.ok(back.node("result-title").textContent === title);
      assert.equal(back.writes.length, 0);
      assert.equal(storage.size, 0);
    }
  }
});

test("return hint is scoped to one locale, contains no account, and only expired results show restart", async () => {
  for (const hasResult of [true, false]) {
    const storage = new Map();
    const h = loadCommentClient(guest, storage);
    await h.ready();
    if (hasResult) h.context.window.snapshotSgtResult = () => ({ scores: [52, 48] });
    h.events.get("moony:before-login")();
    const [key, raw] = [...storage][0];
    const wrong = loadCommentClient(member, new Map(storage), "ko");
    await wrong.ready();
    assert.equal(wrong.node("comment-status").hidden, true);
    const hint = JSON.parse(raw);
    hint.saved -= 3600000;
    storage.set(key, JSON.stringify(hint));
    const back = loadCommentClient(guest, storage);
    await back.ready();
    assert.equal(back.node("comment-status").hidden, !hasResult);
    assert.equal(back.writes.length, 0);
    assert.match(back.node("comment-list").innerHTML, /Public/);
  }
});

test("guest and member editors validate root and reply whitespace without leaving, in six locales", async () => {
  for (const lang of ["ko", "en", "ja", "zh", "vi", "id"]) {
    const html = fs.readFileSync(require.resolve("../_includes/comment_section_" + lang + ".html"), "utf8");
    assert.doesNotMatch(html, /class="comment-form-container" hidden/);
    assert.match(html, /id="cmt-content"[^>]*aria-label="[^"]+"/);
    assert.match(html, /id="cmt-content"[^>]*aria-describedby="[^"]*comment-error/);
    assert.ok(html.indexOf('id="cmt-content"') < html.indexOf('id="cmt-nickname"'));
    for (const user of [guest, member]) {
      const h = returnClient(user, new Map(), lang);
      await h.ready();
      const field = h.node("cmt-content");
      assert.equal(h.node("form").hidden, false);
      assert.equal(h.node("comment-login-message").hidden, user === member);
      if (lang === "ko" && user === guest)
        assert.equal(h.node("comment-login-message").textContent, "등록하려면 로그인해 주세요.");
      for (const reply of [false, true]) {
        if (reply) h.context.startReply(31, h.button(31, "btn-reply"));
        for (const invalid of ["", "  \t\n "]) {
          field.value = invalid;
          await h.context.postComment();
          assert.equal(h.doc.activeElement, field);
          assert.equal(field["aria-invalid"], "true");
          const message = h.node("comment-error").textContent;
          assert.ok(message && message === h.context.t(reply ? "reply_empty" : "content_empty"));
          if (lang === "ko") assert.equal(message, (reply ? "답글" : "댓글") + " 내용을 입력해 주세요.");
          h.fill();
          field.oninput();
          assert.notEqual(field["aria-invalid"], "true");
          assert.equal(h.node("comment-error").textContent, "");
        }
      }
      assert.equal(h.logins.length + h.writes.length, 0);
      h.context.cancelReply();
      assert.equal(h.doc.activeElement, h.button(31, "btn-reply"));
      assert.equal(field.value, " Draft ");
    }
  }
});

test("hidden tabs cannot regain member UI from delayed events; restored tabs query the current account", async () => {
  const h = loadCommentClient(member);
  await h.ready();
  h.fill();
  h.context.document.visibilityState = "hidden";
  h.listeners.get("visibilitychange")();
  h.auth.notify(member);
  assert.equal(h.node("cmt-nickname").hidden, true);
  assert.doesNotMatch(h.node("comment-list").innerHTML, /handleEdit/);
  h.auth.session = async () => guest;
  h.context.document.visibilityState = "visible";
  h.listeners.get("visibilitychange")();
  await tick();
  assert.equal(h.node("cmt-content").value, "");
  assert.equal(h.node("cmt-nickname").hidden, true);
  assert.equal(h.writes.length, 0);
});

test("no subscription, invalid session or unavailable auth cannot enable writing on focus", async () => {
  for (const kind of ["noSubscription", "invalid", "noAuth"]) {
    const h = loadCommentClient(member);
    if (kind === "noSubscription") delete h.auth.subscribe;
    if (kind === "invalid") h.auth.session = async () => ({ user: { id: " " } });
    if (kind === "noAuth") delete h.context.window.MoonyAuth;
    await h.ready();
    h.events.get("focus")();
    await tick();
    h.fill();
    await h.context.postComment();
    assert.equal(h.node("cmt-nickname").hidden, true);
    assert.equal(h.writes.length, 0);
  }
});

if (process.env.SGT_SYNTHETIC_CONTAINER) {
  test("confirmed reply return writes to the original page-two parent only on explicit submit", async () => {
    const { run } = require("./sgt-member-db");
    const read = () => run("anon", "list", { page: 2 });
    const before = read();
    const storage = new Map();
    const first = returnClient(guest, storage);
    first.auth.comment = async (_, op, args) => run("anon", op, args);
    await first.ready();
    await first.context.fetchComments(2);
    first.context.window.scrollY = 1290;
    first.context.startReply(1, first.button(1, "btn-reply"));
    first.fill();
    first.auth.login = async (details) => first.events.get("moony:before-login")({
      detail: { ...details, returnId, expires: Date.now() + 590000 },
      preventDefault() { assert.fail("draft was not stored"); },
    });
    await first.context.postComment();
    first.events.get("pagehide")();
    assert.deepEqual(read(), before);
    const abort = returnClient(guest, new Map(storage));
    abort.auth.comment = async (_, op, args) => run("anon", op, args);
    confirmDraft(abort, cancelled);
    await abort.ready();
    assert.equal(abort.node("cmt-content").value, " Draft ");
    assert.deepEqual(read(), before);
    const back = returnClient(member, storage);
    confirmDraft(back, completed);
    back.auth.comment = async (_, op, args) => run(1, op, args);
    await back.ready();
    assert.equal(back.checks, 1);
    assert.equal(vm.runInContext("currentCommentPage", back.context), 2);
    assert.equal(back.doc.activeElement, back.node("cmt-content"));
    assert.deepEqual(read(), before);
    assert.equal(back.node("cmt-content").value, " Draft ");
    await Promise.all([back.context.postComment(), back.context.postComment()]);
    const added = read().replies.filter((r) => !before.replies.some((old) => old.id === r.id));
    assert.equal(added.length, 1);
    assert.equal(added[0].parent_id, 1);
    assert.equal(added[0].content, "Draft");
    assert.equal(added[0].nickname, member.nickname);
    assert.equal(run(1, "list", { page: 2 }).replies.find(r => r.id === added[0].id).mine, true);
    run(1, "delete", { id: added[0].id });
    assert.deepEqual(read(), before);
  });

  test("client to isolated DB: explicit reply, independent reload, owner edit, logout and deletion", async () => {
    const { run } = require("./sgt-member-db");
    const h = loadCommentClient(guest);
    let role = "anon";
    h.auth.comment = async (app, op, args) => {
      assert.equal(app, "sanggyeonrye-test");
      return run(role, op, args);
    };
    await h.ready();
    await h.context.fetchComments(2);
    assert.match(h.node("comment-list").innerHTML, /Public reply/);
    assert.doesNotMatch(h.node("comment-list").innerHTML, /handleEdit/);
    const read = () => run("anon", "list", { page: 2 });
    const before = read();
    role = 1;
    h.auth.session = async () => member;
    h.auth.notify(member);
    await tick();
    assert.deepEqual(read(), before);
    const trigger = { closest: () => ({ querySelector: () => ({ textContent: "Archive" }) }) };
    h.context.startReply(1, trigger);
    h.fill();
    await h.context.postComment();
    const posted = read().replies;
    assert.equal(posted.length, 2);
    const id = posted[1].id;
    assert.equal(posted[1].content, "Draft");
    assert.equal(posted[1].parent_id, 1);
    assert.equal(posted[1].mine, false);
    assert.match(h.node("comment-list").innerHTML, /handleEdit/);
    h.prompts.push("After edit");
    await h.context.handleEdit(id, "Draft");
    assert.equal(read().replies[1].content, "After edit");
    role = "anon";
    h.auth.session = async () => guest;
    h.auth.notify(guest);
    await tick();
    assert.doesNotMatch(h.node("comment-list").innerHTML, /handleEdit/);
    await h.context.handleDelete(id);
    assert.equal(read().replies.length, 2);
    role = 1;
    h.auth.session = async () => member;
    h.auth.notify(member);
    await tick();
    h.prompts.push(true);
    await h.context.handleDelete(id);
    assert.deepEqual(read(), before);
  });
}

test("logout and tab return keep a visible thread even if another post moves it to another page", async () => {
  const h = loadCommentClient(member);
  await h.ready();
  const visible = h.node("comment-31");
  visible.id = "comment-31";
  h.context.document.querySelectorAll = (selector) => selector === ".comment-item" ? [visible] : [];
  h.auth.session = async () => guest;
  h.auth.notify(guest);
  await tick();
  assert.equal(h.reads.at(-1).anchor, 31);
  h.events.get("pagehide")();
  h.events.get("pageshow")({ persisted: true });
  await tick();
  assert.equal(h.reads.at(-1).anchor, 31);
  assert.equal(h.writes.length, 0);
});

// Model the browser's removal of a focused descendant on innerHTML replacement.
// Only the rows and controls emitted by the real renderer can receive focus.
function focusClient(session = member, storage = new Map(), lang = "ja") {
  const h = loadCommentClient(session, storage, lang);
  const doc = h.context.document;
  const list = h.node("comment-list");
  const rows = new Map();
  const moves = [];
  doc.body = doc.activeElement = h.node("body");
  doc.hasFocus = () => true;
  doc.getElementById = (id) => /^comment-\d+$/.test(id) ? rows.get(id) || null : h.node(id);
  list.contains = (row) => !!row && rows.get(row.id) === row;
  function select(element) {
    assert.ok(element && element.isConnected !== false);
    doc.activeElement = element;
    h.listeners.get("focusin")?.({ target: element });
  }
  Object.defineProperty(list, "innerHTML", {
    set(html) {
      if (list.contains(doc.activeElement.closest(".comment-item"))) {
        doc.activeElement.isConnected = false;
        doc.activeElement = doc.body;
      }
      rows.clear();
      for (const part of html.split('<div class="comment-item').slice(1)) {
        const id = part.match(/id="(comment-\d+)"/)[1];
        const row = {
          id,
          getBoundingClientRect: () => doc.rowRect?.() ?? ({
            top: 1734 - h.context.window.scrollY, bottom: 1840 - h.context.window.scrollY,
          }),
        };
        rows.set(id, row);
        const controls = new Map();
        function bind(element, menu = false) {
          element.isConnected = true;
          element.closest = (selector) => {
            if (selector === ".comment-item") return row;
            return menu && selector === ".more-menu-container" ? element : null;
          };
          element.focus = (options) => {
            moves.push({ id, preventScroll: options?.preventScroll });
            select(element);
          };
        }
        bind(row);
        for (const name of ["btn-more", "btn-reply"]) {
          if (!part.includes('class="' + name + '"')) continue;
          const button = {};
          bind(button, name === "btn-more");
          controls.set("." + name, button);
        }
        row.querySelector = (selector) =>
          selector === ".cmt-user" ? { textContent: "Fixture" } : controls.get(selector) || null;
      }
    },
  });
  const row = (id) => rows.get("comment-" + id);
  const button = (id, name) => row(id).querySelector("." + name);
  return { ...h, doc, moves, select, row, button };
}

function returnClient(session, storage, lang = "ja") {
  const h = focusClient(session, storage, lang);
  h.checks = 0;
  h.auth.consumeLoginReturn = async (...args) => {
    h.checks++;
    assert.deepEqual(args, []);
    return { loginCompleted: true };
  };
  const w = h.context.window;
  w.scrollY = 0;
  w.innerHeight = 1161;
  w.scrollBy = ({ top }) => { w.scrollY += top; };
  w.scrollTo = ({ top }) => { w.scrollY = top; };
  for (const id of ["comment-login-message", "cmt-content"]) {
    const field = h.node(id);
    field.id = id;
    field.focus = () => h.select(field);
  }
  h.node("cmt-content").getBoundingClientRect = () => ({
    top: 1520 - w.scrollY, bottom: 1640 - w.scrollY,
  });
  h.node("reply-indicator").getBoundingClientRect = () => ({
    top: 1460 - w.scrollY, bottom: 1500 - w.scrollY,
  });
  return h;
}

async function throughHeader({ lang = "ja", reply = true, abandon = false, prompt = false, firstPointer } = {}) {
  const storage = new Map();
  const h = returnClient(guest, storage, lang);
  await h.ready();
  h.context.window.scrollY = 1290;
  if (prompt) h.doc.querySelectorAll = (selector) => selector === ".comment-item" ? [h.row(31)] : [];
  if (reply) {
    h.context.startReply(31, h.button(31, "btn-reply"));
    assert.equal(h.doc.activeElement, h.node("cmt-content"));
  }
  if (abandon) h.select(h.node("unrelated"));
  // Home and the shared header's nested dialog precede the provider request.
  h.listeners.get("keydown")({ key: "Home", target: h.doc.activeElement });
  h.context.window.scrollY = 0;
  const header = h.node("header");
  header.closest = (s) => s.includes("moony-studio-header") ? header : null;
  if (firstPointer) h.listeners.get("pointerdown")({ target: firstPointer === "header" ? header : h.doc.body });
  h.select(header);
  h.events.get("moony:before-login")({ detail: { app: "sanggyeonrye-test", lang } });
  h.events.get("pagehide")();
  assert.equal(storage.size, 1);
  assert.doesNotMatch([...storage.values()][0], /Fixture|Public|20000000|Draft/);
  return storage;
}


// S4/Z5 and S5 share the same parent and editor geometry relative to the row.
// Replay document layout and scroll independently. A resize alone is not a failed return.
async function replyLayout() {
  const h = returnClient(member, await throughHeader());
  const w = h.context.window, frames = [], timers = new Map(), moves = [];
  let layoutTop = 1679.62890625, resize, visualResize;
  const rect = (offset, height) => {
    const top = layoutTop + offset - w.scrollY;
    return { top, bottom: top + height, height };
  };
  h.doc.rowRect = () => rect(0, 109.47265625);
  h.node("reply-indicator").getBoundingClientRect = () => rect(-274.21875, 47.67578125);
  h.node("cmt-content").getBoundingClientRect = () => rect(-214.55078125, 120);
  w.innerWidth = 2392;
  w.innerHeight = 1117;
  w.visualViewport = {
    offsetTop: 0, get height() { return this.limit ?? w.innerHeight; },
    addEventListener(type, fn) { if (type === "resize") visualResize = fn; },
    removeEventListener(type) { if (type === "resize") visualResize = null; },
  };
  w.ResizeObserver = class {
    constructor(fn) { resize = fn; }
    observe() {}
    disconnect() { resize = null; }
  };
  w.scrollBy = ({ top }) => { w.scrollY += top; moves.push(top); };
  h.context.requestAnimationFrame = (fn) => frames.push(fn);
  h.context.setTimeout = (fn, ms) => { timers.set(fn, ms); return fn; };
  h.context.clearTimeout = (fn) => timers.delete(fn);
  async function paint() {
    for (let i = 0; frames.length; i++) {
      assert.ok(i < 5, "unbounded reply repositioning");
      for (const fn of frames.splice(0)) await fn();
      await tick();
    }
  }
  function visible({ parent = true, label = true } = {}) {
    const editor = h.node("cmt-content");
    assert.equal(h.doc.activeElement, editor);
    assert.equal(h.node("reply-indicator").style.display, "flex");
    assert.match(h.node("reply-indicator").innerHTML, /btn-cancel-reply/);
    const { offsetTop: top, height } = w.visualViewport;
    function fits(box, name) {
      assert.ok(box.top >= top + 4 && box.bottom <= top + height - 4, name);
    }
    fits(editor.getBoundingClientRect(), "reply editor or focus ring outside viewport");
    if (label) fits(h.node("reply-indicator").getBoundingClientRect(), "reply label or cancel clipped");
    if (parent) fits(h.row(31).getBoundingClientRect(), "parent clipped despite room");
    assert.equal(h.checks, 1);
    assert.equal(h.writes.length, 0);
  }
  function narrow() {
    layoutTop = 1762.421875;
    w.innerWidth = 1212;
    w.innerHeight = 1161;
  }
  return Object.assign(h, { w, paint, visible, narrow, scrolls: moves,
    reflow(top) { layoutTop = top; resize?.(); },
    keyboard(top, height) { w.visualViewport.offsetTop = top; w.visualViewport.limit = height; visualResize?.(); },
    expire() { for (const [fn, ms] of timers) if (ms <= 3000) fn(); },
  });
}

test("S5: restore a clipped focused reply after viewport reflow without pinning visible controls", async () => {
  for (const order of ["resize-first", "scroll-first"]) {
    const h = await replyLayout();
    await h.ready();
    await h.paint();
    h.visible(); // S4/Z5
    h.events.get("scroll")(); // asynchronous acknowledgement of our own scroll
    h.narrow();
    h.w.scrollY = 1673.75;
    assert.equal(h.row(31).getBoundingClientRect().top, 88.671875);
    assert.equal(h.node("cmt-content").getBoundingClientRect().bottom, -5.87890625);
    if (order === "scroll-first") h.events.get("scroll")();
    h.events.get("resize")();
    if (order === "resize-first") h.events.get("scroll")();
    await h.paint();
    h.visible();
    for (let n = 0; n < 8; n++) {
      h.events.get("scroll")();
      h.events.get("resize")();
      await h.paint();
    }
    assert.equal(h.scrolls.length, 2, "expected only initial positioning and one repair");
    assert.equal(vm.runInContext("replyingToId", h.context), 31);
  }
});

test("a visible S4 width change needs no scroll, but actual layout and keyboard clipping do", async () => {
  for (const cause of ["width", "layout", "keyboard", "height", "tight-label", "editor-only"]) {
    const h = await replyLayout();
    await h.ready();
    await h.paint();
    h.narrow();
    h.events.get("resize")();
    await h.paint();
    h.visible();
    assert.equal(h.scrolls.length, 1);
    if (cause === "layout") h.reflow(1350);
    if (cause === "width") { h.w.innerWidth = 830; h.w.scrollY = 1673.75; h.events.get("resize")(); }
    if (cause === "keyboard") h.keyboard(100, 245);
    if (["height", "tight-label", "editor-only"].includes(cause)) {
      h.w.innerHeight = { height: 305, "tight-label": 191, "editor-only": 131 }[cause];
      h.events.get("resize")();
    }
    await h.paint();
    h.visible({ parent: cause === "layout" || cause === "width", label: cause !== "editor-only" });
    assert.equal(h.scrolls.length, 2, cause);
  }
});

test("fully visible controls near the viewport edge do not snap back to the old row position", async () => {
  const h = await replyLayout();
  await h.ready();
  await h.paint();
  h.reflow(h.w.scrollY + 280);
  await h.paint();
  h.visible();
  assert.equal(h.scrolls.length, 1, "visible reply was pinned to its former offset");
});

test("initial activation and late list measure the current viewport only after confirmation", async () => {
  const h = await replyLayout();
  let focused = false;
  h.doc.hasFocus = () => focused;
  await h.ready();
  await h.paint();
  assert.equal(h.checks, 0);
  const pending = Promise.withResolvers();
  h.auth.comment = () => pending.promise;
  focused = true;
  h.events.get("focus")();
  await tick();
  h.narrow();
  h.events.get("resize")();
  assert.equal(h.scrolls.length, 0);
  pending.resolve(page);
  await tick();
  await h.paint();
  h.visible();
  assert.equal(h.scrolls.length, 1);
});

test("reply layout correction ends after settling even when the layout keeps changing", async () => {
  const h = await replyLayout();
  await h.ready();
  await h.paint();
  for (const top of [1300, 2500, 1300, 2500]) {
    h.reflow(top);
    await h.paint();
  }
  assert.ok(h.scrolls.length > 1 && h.scrolls.length <= 3);
  assert.equal(h.checks, 1);
  assert.equal(h.writes.length, 0);
});

test("a pending reply adjustment yields to input, other focus, account changes and expiry", async () => {
  for (const action of ["wheel", "touchmove", "pointerdown", "keydown", "input", "focus", "scroll",
      "cancel", "hidden", "logout", "switch", "expired"]) {
    const h = await replyLayout();
    await h.ready();
    await h.paint();
    if (action === "scroll") { h.w.scrollY = 800; h.events.get("scroll")(); }
    if (action === "expired") h.expire();
    h.narrow();
    h.w.scrollY = 1673.75;
    h.events.get("resize")();
    if (action === "focus") h.select(h.node("cmt-nickname"));
    if (action === "cancel") h.context.cancelReply(false);
    if (action === "hidden") { h.doc.visibilityState = "hidden"; h.listeners.get("visibilitychange")(); }
    if (action === "logout" || action === "switch") await h.auth.notify(action === "logout" ? guest : other);
    if (["pointerdown", "wheel", "touchmove", "keydown", "input"].includes(action))
      h.listeners.get(action)?.({ key: "PageDown", target: h.doc.body });
    const before = h.doc.activeElement;
    await h.paint();
    assert.equal(h.scrolls.length, 1, action);
    assert.equal(h.w.scrollY, 1673.75, action);
    assert.equal(h.doc.activeElement, before, action);
    if (["cancel", "logout", "switch"].includes(action))
      assert.equal(vm.runInContext("replyingToId", h.context), null);
    assert.equal(h.checks, 1);
    assert.equal(h.writes.length, 0);
  }
});

test("RA/ZA: an actual outside click abandons the prompt, a header retry alone does not", async () => {
  for (const outside of [true, false]) {
    const h = returnClient(other, await throughHeader({ firstPointer: outside ? "outside" : "header" }));
    h.auth.consumeLoginReturn = async () => { h.checks++; return { loginCompleted: false }; };
    await h.ready();
    assert.equal(h.checks, outside ? 0 : 1);
    assert.equal(h.doc.activeElement, outside ? h.doc.body : h.row(31));
    assert.equal(h.context.window.scrollY, outside ? 0 : 1290);
    assert.equal(vm.runInContext("replyingToId", h.context), null);
    assert.equal(h.writes.length, 0);
  }
});

test("successful header login resumes the requested live parent and visible editor only once", async () => {
  for (const lang of ["ko", "en", "ja", "zh", "vi", "id"]) {
    const storage = await throughHeader({ lang });
    const h = returnClient(other, storage, lang);
    h.auth.subscribe = function (notify) {
      this.notify = notify;
      notify(other); // A known session can be delivered synchronously.
      return () => {};
    };
    await h.ready();
    assert.equal(h.reads.at(-1).anchor, 31);
    assert.equal(h.checks, 1, "missing single-use login confirmation");
    assert.equal(h.node("reply-indicator").style.display, "flex", "missing reply indicator");
    assert.match(h.node("reply-indicator").innerHTML, /Fixture/);
    assert.equal(h.doc.activeElement, h.node("cmt-content"));
    const rect = h.doc.activeElement.getBoundingClientRect();
    assert.ok(rect.top >= 0 && rect.bottom <= h.context.window.innerHeight);
    assert.equal(h.row(31).getBoundingClientRect().top, 444);
    assert.equal(storage.size, 0);
    assert.equal(h.writes.length, 0);
    h.fill();
    await h.context.postComment();
    assert.equal(h.writes.length, 1);
    assert.equal(h.writes[0][1].parent_id, 31);
  }
});

test("cancelled or refused login returns to the clicked row before its reply button", async () => {
  for (const stage of ["cancelled", "denied"]) {
    const h = returnClient({ user: null, stage }, await throughHeader());
    await h.ready();
    assert.equal(h.row(31).getBoundingClientRect().top, 444, "lost pre-header position");
    assert.equal(h.doc.activeElement, h.row(31));
    assert.equal(h.row(31).tabIndex, -1);
    assert.ok(h.button(31, "btn-reply"));
    assert.equal(h.checks, 0);
    assert.equal(h.node("cmt-nickname").hidden, true);
    assert.equal(h.writes.length, 0);
    await h.auth.notify(member);
    assert.notEqual(h.node("reply-indicator").style.display, "flex");
  }
});

test("Home from visible comments without a reply click preserves the header position", async () => {
  for (const session of [guest, { user: null, stage: "denied" }, member]) {
    const h = returnClient(session, await throughHeader({ reply: false, prompt: true }));
    await h.ready();
    assert.equal(h.context.window.scrollY, 0, "Home must not imply a comment request");
    assert.equal(h.doc.activeElement, h.doc.body);
    assert.equal(h.checks, 0);
    assert.equal(vm.runInContext("replyingToId", h.context), null);
    assert.equal(h.writes.length, 0);
  }
});

test("prior login in another tab, cancelled, unknown or unsupported confirmation only restore reading", async () => {
  for (const cause of ["other-tab", "cancelled", "missing", "failure", "malformed"]) {
    const h = returnClient(other, await throughHeader());
    if (cause === "missing") delete h.auth.consumeLoginReturn;
    else h.auth.consumeLoginReturn = async () => {
      h.checks++;
      if (cause === "failure") throw Error("offline");
      return { loginCompleted: cause === "malformed" ? "true" : false };
    };
    await h.ready();
    assert.equal(vm.runInContext("replyingToId", h.context), null, "unconfirmed return selected a parent");
    assert.equal(h.doc.activeElement, h.row(31));
    assert.equal(h.checks, cause === "missing" ? 0 : 1);
    assert.equal(h.writes.length, 0, cause);
    assert.equal(h.node("cmt-content").value, "", cause);
    h.context.startReply(31, h.button(31, "btn-reply"));
    assert.equal(h.node("reply-indicator").style.display, "flex");
    assert.equal(h.checks, cause === "missing" ? 0 : 1);
    await h.auth.notify(guest);
    assert.equal(vm.runInContext("replyingToId", h.context), null);
    assert.equal(h.node("cmt-nickname").hidden, true);
    assert.equal(h.writes.length, 0, cause);
  }
});

test("concurrent refreshes share one check and a later user action, logout or account change wins", async () => {
  for (const action of ["refresh", "moved", "scrolled", "logout", "switch", "relogin", "expired"]) {
    const h = returnClient(member, await throughHeader());
    const confirmation = Promise.withResolvers();
    h.auth.consumeLoginReturn = () => { h.checks++; return confirmation.promise; };
    await h.ready();
    assert.equal(h.checks, 1, "return check never started");
    assert.equal(vm.runInContext("replyingToId", h.context), null);
    if (action === "refresh") h.events.get("focus")();
    if (action === "moved") h.select(h.node("cmt-nickname"));
    if (action === "scrolled") {
      h.context.window.scrollY = 640;
      h.listeners.get("wheel")({ target: h.doc.body });
    }
    if (action === "logout") h.auth.notify(guest);
    if (action === "relogin") {
      h.auth.notify(guest);
      h.auth.notify(member);
    }
    if (action === "switch") h.auth.notify(other);
    if (action === "expired") vm.runInContext("returnHint.saved -= 660000", h.context);
    await tick();
    confirmation.resolve({ loginCompleted: true });
    await tick();
    assert.equal(h.checks, 1);
    assert.equal(vm.runInContext("replyingToId", h.context), action === "refresh" ? 31 : null, action);
    if (action === "moved") assert.equal(h.doc.activeElement, h.node("cmt-nickname"));
    if (action === "scrolled") assert.equal(h.context.window.scrollY, 640);
    if (["logout", "switch", "relogin"].includes(action)) assert.equal(h.doc.activeElement, h.row(31));
    assert.equal(h.writes.length, 0);
  }
});

test("a short screen prioritizes the reply label and full editor over the previous offset", async () => {
  const h = returnClient(member, await throughHeader());
  h.context.window.innerHeight = 300;
  await h.ready();
  assert.equal(h.doc.activeElement === h.node("cmt-content"), true, "short screen lost editor focus");
  assert.ok(h.node("reply-indicator").getBoundingClientRect().top >= 0);
  assert.ok(h.node("cmt-content").getBoundingClientRect().bottom <= 300);
  assert.equal(h.writes.length, 0);
});

test("ordinary header login, abandoned prompts and visible list anchors never imply reply", async () => {
  for (const options of [{ reply: false }, { abandon: true }]) {
    const h = returnClient(member, await throughHeader(options));
    await h.ready();
    assert.equal(h.reads[0].anchor, undefined, "abandoned reply leaked to general login");
    assert.equal(h.checks, 0);
    assert.equal(h.doc.activeElement, h.doc.body);
    assert.equal(h.context.window.scrollY, 0);
    assert.equal(vm.runInContext("replyingToId", h.context), null);
  }
});

test("deleted, missing, expired, nested and wrong-app or wrong-language parents cannot resume a reply", async () => {
  for (const reason of ["deleted", "missing", "expired", "language", "app", "nested"]) {
    const storage = await throughHeader();
    const [key, raw] = [...storage][0];
    if (reason === "expired") storage.set(key, JSON.stringify({ ...JSON.parse(raw), saved: Date.now() - 660000 }));
    if (reason === "app") storage.set(key, JSON.stringify({ ...JSON.parse(raw), app: "home" }));
    const h = returnClient(other, storage, reason === "language" ? "en" : "ja");
    if (reason === "deleted") h.auth.comment = async () => ({ ...page, comments: [{ ...comment, deleted_at: "now" }] });
    if (reason === "missing") h.auth.comment = async () => ({ ...page, comments: [{ ...comment, id: 42 }] });
    if (reason === "nested") h.auth.comment = async () => ({ ...page, comments: [{ ...comment, parent_id: 42 }] });
    await h.ready();
    assert.equal(vm.runInContext("replyingToId", h.context), null);
    assert.equal(h.doc.activeElement, h.doc.body);
    assert.equal(h.writes.length, 0);
    assert.equal(storage.size, 0);
    assert.equal(h.checks, 0);
  }
});

test("user navigation before the return frame cancels both scrolling and reply activation", async () => {
  for (const choice of ["wheel", "focusin", "keydown", "scroll", "touchmove", "pointerdown"]) {
    const h = returnClient(member, await throughHeader());
    const frames = [];
    h.context.requestAnimationFrame = (fn) => frames.push(fn);
    await h.ready();
    h.context.window.scrollY = 640;
    if (choice === "focusin") h.select(h.node("cmt-nickname"));
    else if (choice === "scroll") h.events.get("scroll")?.();
    else h.listeners.get(choice)?.({ key: "PageDown", target: h.doc.body });
    for (const frame of frames) await frame();
    assert.equal(h.context.window.scrollY, 640, "login return overrode user movement");
    assert.equal(h.checks, 0);
    assert.equal(h.doc.activeElement, choice === "focusin" ? h.node("cmt-nickname") : h.doc.body);
    assert.equal(vm.runInContext("replyingToId", h.context), null);
  }
});

test("a synchronously observed guest or different member cannot transfer a reply to the next login", async () => {
  for (const cached of [guest, member]) {
    const h = returnClient(other, await throughHeader());
    h.auth.subscribe = (fn) => {
      fn(cached);
      return () => {};
    };
    await h.ready();
    assert.equal(h.checks, 0, "cached session change must retire reply");
    assert.equal(h.doc.activeElement, h.row(31));
    assert.equal(h.writes.length, 0);
  }
});

test("a delayed login reply cannot follow logout, another account or a hidden tab", async () => {
  for (const next of [guest, other]) {
    const h = returnClient(member, await throughHeader());
    const pending = Promise.withResolvers();
    h.auth.comment = () => pending.promise;
    await h.ready();
    h.doc.visibilityState = "hidden";
    h.listeners.get("visibilitychange")();
    h.auth.notify(next);
    pending.resolve(page);
    await tick();
    assert.equal(h.doc.activeElement, h.doc.body);
    h.auth.session = async () => next;
    h.doc.visibilityState = "visible";
    h.listeners.get("visibilitychange")();
    await tick();
    assert.equal(h.doc.activeElement, h.row(31));
    assert.equal(h.checks, 0);
    assert.equal(vm.runInContext("replyingToId", h.context), null);
    assert.equal(h.writes.length, 0);
  }
});

test("a guest-to-member change, A-to-B or A-logout-A while loading retires the original reply", async () => {
  for (const [initial, changes] of [[guest, [member]], [member, [other]], [member, [guest, member]]]) {
    const h = returnClient(initial, await throughHeader());
    const pending = Promise.withResolvers();
    h.auth.comment = () => pending.promise;
    await h.ready();
    for (const next of changes) h.auth.notify(next);
    pending.resolve(page);
    await tick();
    assert.equal(h.checks, 0);
    assert.equal(vm.runInContext("replyingToId", h.context), null);
    assert.equal(h.row(31).getBoundingClientRect().top, 444, "session change lost reading position");
    h.context.startReply(31, h.button(31, "btn-reply"));
    assert.equal(h.doc.activeElement, h.node("cmt-content"));
    assert.equal(vm.runInContext("replyingToId", h.context), 31);
    assert.equal(h.checks, 0);
    assert.equal(h.writes.length, 0);
  }
});

test("logout and B login keep focus on A's reply across both renders, without scrolling", async () => {
  const h = focusClient();
  await h.ready();
  h.select(h.button(31, "btn-more"));
  const logout = h.auth.notify(guest);
  assert.equal(h.button(31, "btn-more"), null);
  assert.equal(h.doc.activeElement, h.button(31, "btn-reply"), "logout dropped menu focus");
  await logout;
  assert.equal(h.doc.activeElement, h.button(31, "btn-reply"));
  h.auth.comment = async () => ({
    ...page,
    comments: [{ ...comment, mine: false }],
    replies: [{ ...comment, id: 32, parent_id: 31 }],
  });
  await h.auth.notify(other);
  assert.equal(h.doc.activeElement, h.button(31, "btn-reply"));
  assert.equal(h.button(31, "btn-more"), null);
  assert.ok(h.button(32, "btn-more"));
  assert.ok(h.moves.every((move) => move.id === "comment-31" && move.preventScroll));
  assert.equal(h.writes.length, 0);
});

test("an inactive tab defers reply focus until return and honors a later choice", async () => {
  const h = focusClient(guest);
  await h.ready();
  h.select(h.button(31, "btn-reply"));
  h.doc.visibilityState = "hidden";
  h.listeners.get("visibilitychange")();
  h.doc.hasFocus = () => false;
  h.auth.session = async () => member;
  h.doc.visibilityState = "visible";
  h.listeners.get("visibilitychange")();
  await tick();
  assert.equal(h.moves.length, 0);
  h.doc.hasFocus = () => true;
  h.events.get("focus")();
  await tick();
  assert.equal(h.doc.activeElement, h.button(31, "btn-reply"), "tab return dropped reply focus");
  h.events.get("pagehide")();
  h.select(h.node("cmt-content"));
  h.events.get("pageshow")({ persisted: true });
  await tick();
  assert.equal(h.doc.activeElement, h.node("cmt-content"));
});

test("a deferred focus is discarded if its row vanishes or the user moves away", async () => {
  for (const change of ["empty", "moved"]) {
    const h = focusClient(guest);
    await h.ready();
    h.select(h.button(31, "btn-reply"));
    h.doc.hasFocus = () => false;
    await h.auth.notify(member);
    if (change === "empty") {
      h.context.renderComments([], []);
    } else {
      h.select(h.node("cmt-nickname"));
      h.doc.activeElement = h.doc.body;
    }
    h.doc.hasFocus = () => true;
    h.events.get("focus")();
    await tick();
    assert.equal(h.doc.activeElement, h.doc.body);
    assert.equal(h.moves.length, 0);
  }
});

test("a reply or deleted parent keeps its own row, never a neighbor or a vanished target", async () => {
  const h = focusClient();
  const reply = { ...comment, id: 32, parent_id: 31 };
  h.auth.comment = async () => ({ ...page, replies: [reply] });
  await h.ready();
  h.select(h.button(32, "btn-more"));
  await h.auth.notify(guest);
  assert.equal(h.doc.activeElement, h.row(32), "reply lost its row focus");
  assert.equal(h.row(32).tabIndex, -1);
  h.select(h.button(31, "btn-reply"));
  h.context.renderComments([{ ...comment, deleted_at: "now" }], [reply]);
  assert.equal(h.doc.activeElement, h.row(31));
  assert.equal(h.row(31).tabIndex, -1);
  h.context.renderComments([{ ...comment, id: 33 }], []);
  h.context.renderComments([comment], []);
  assert.equal(h.doc.activeElement, h.doc.body);
});

test("a late public list keeps the user's new comment or input focus", async () => {
  const h = focusClient();
  const two = { ...page, comments: [comment, { ...comment, id: 33, mine: false }], count: 2 };
  h.auth.comment = async () => two;
  await h.ready();
  h.select(h.button(31, "btn-more"));
  let finish;
  h.auth.comment = () => new Promise((resolve) => { finish = resolve; });
  const logout = h.auth.notify(guest);
  h.select(h.button(33, "btn-reply"));
  finish(two);
  await logout;
  assert.equal(h.doc.activeElement, h.button(33, "btn-reply"), "late read dropped new reply focus");
  const login = h.auth.notify(other);
  h.select(h.node("cmt-content"));
  h.fill();
  finish(two);
  await login;
  assert.equal(h.doc.activeElement, h.node("cmt-content"));
  assert.equal(h.node("cmt-content").value, " Draft ");
});

const draftKey = "sgt.comment.draft.v1";
const returnId = "4bd04cea-0cd7-41a5-986c-0284909de68b";
const completed = { loginCompleted: true, loginCancelled: false };
const cancelled = { loginCompleted: false, loginCancelled: true };

async function composeGuest({ lang = "ko", reply = true, reject = false, full = false } = {}) {
  const storage = new Map();
  const h = returnClient(guest, storage, lang);
  await h.ready();
  const field = h.node("cmt-content");
  h.context.window.snapshotSgtResult = () => ({ scores: [63, 37], first: "freepass", male: false });
  h.context.window.scrollY = 1350;
  h.fill();
  if (reply) {
    h.context.startReply(31, h.button(31, "btn-reply"));
    assert.equal(field.value, "");
  }
  field.value = "  Keep\nthis text  ";
  field.setSelectionRange(2, 6, "backward");
  let prevented = false;
  const store = h.context.window.sessionStorage;
  const set = store.setItem;
  if (full) store.setItem = (k, v) => {
    if (k === draftKey) throw Error("Quota");
    set(k, v);
  };
  h.auth.login = async (data) => {
    h.logins.push(JSON.parse(JSON.stringify(data)));
    h.events.get("moony:before-login")({
      detail: { ...data, returnId, expires: Date.now() + 590000 },
      preventDefault() { prevented = true; },
    });
    if (prevented || reject) throw Error("Unavailable");
  };
  await Promise.all([h.context.postComment(), h.context.postComment()]);
  assert.deepEqual(h.logins, [{ app: "sanggyeonrye-test", lang, intent: "comment" }]);
  assert.equal(prevented, full);
  assert.equal(h.writes.length, 0);
  if (!full && !reject) {
    assert.equal(storage.size, 2);
    assert.doesNotMatch(storage.get("sgt.login.return.v1"), /Keep|Draft|Fixture|20000000/);
    assert.doesNotMatch(storage.get(draftKey), /Fixture|20000000|scores/);
    h.events.get("pagehide")();
    assert.equal(field.value, "");
  }
  return { h, storage };
}

function confirmDraft(h, outcome) {
  h.auth.consumeLoginReturn = async (options) => {
    h.checks++;
    assert.deepEqual(JSON.parse(JSON.stringify(options)), { returnId });
    return outcome;
  };
}

test("guest root and reply drafts return once with locale, score, caret and original parent; only Submit writes", async () => {
  for (const [index, lang] of ["ko", "ja", "en", "zh", "id", "vi"].entries()) {
    const reply = index % 2 === 0;
    for (const outcome of [completed, cancelled]) {
      const { storage } = await composeGuest({ lang, reply });
      const session = outcome === completed ? member : guest;
      const h = returnClient(session, storage, lang);
      let restored;
      h.context.window.restoreSgtResult = (result) => { restored = result; };
      confirmDraft(h, outcome);
      await h.ready();
      assert.equal(h.checks, 1);
      assert.equal(storage.size, 0);
      assert.equal(restored.scores.join(), "63,37");
      const field = h.node("cmt-content");
      assert.equal(h.doc.activeElement, field);
      assert.equal(field.value, "  Keep\nthis text  ");
      assert.deepEqual([field.selectionStart, field.selectionEnd, field.selectionDirection], [2, 6, "backward"]);
      assert.equal(field.getBoundingClientRect().top, 170);
      assert.equal(vm.runInContext("replyingToId", h.context), reply ? 31 : null);
      const status = h.node("comment-status");
      assert.equal(status.hidden, outcome === completed);
      assert.equal(status.textContent, outcome === cancelled ? h.context.t("draft_cancelled") : "");
      if (lang === "ko" && outcome === cancelled)
        assert.equal(status.textContent, "로그인을 취소했어요. 초안은 그대로예요.");
      assert.equal(h.writes.length, 0);
      if (session === member) {
        await Promise.all([h.context.postComment(), h.context.postComment()]);
        assert.deepEqual(h.writes, [["create", { content: "Keep\nthis text", nickname: member.nickname, parent_id: reply ? 31 : null }]]);
        assert.equal(field.value, reply ? " Draft " : "");
      }
      const reload = returnClient(session, storage, lang);
      await reload.ready();
      assert.equal(reload.checks + reload.writes.length, 0);
      assert.equal(reload.node("cmt-content").value, "");
    }
  }
});

test("draft storage and login failures leave the editor intact and do not start a retry", async () => {
  for (const full of [true, false]) {
    const { h, storage } = await composeGuest({ full, reject: true });
    assert.equal(h.node("cmt-content").value, "  Keep\nthis text  ");
    assert.equal(storage.size, 0);
    assert.equal(h.node("comment-status").textContent, h.context.t("offline"));
  }
});

test("bfcache consumes only a confirmed guest cancellation and keeps the draft on same-tab focus", async () => {
  const { h, storage } = await composeGuest();
  confirmDraft(h, cancelled);
  h.events.get("pageshow")({ persisted: true });
  await tick();
  h.events.get("focus")();
  await tick();
  assert.equal(h.checks, 1);
  assert.equal(storage.size, 0);
  assert.equal(h.node("cmt-content").value, "  Keep\nthis text  ");
  assert.equal(h.writes.length, 0);
  await h.auth.notify(member);
  assert.equal(h.node("cmt-content").value, "");
});

test("unverified, wrong route, old, cloned or changed account returns never reveal a draft", async () => {
  const { storage } = await composeGuest();
  for (const reason of ["missing", "malformed", "negative", "wrongUser", "wrongGuest", "unnamed", "path", "lang", "expired", "other", "relogin"]) {
    const copy = new Map(storage);
    const session = reason === "unnamed" ? { ...member, nickname: "" } : reason === "wrongGuest" ? guest : member;
    const h = returnClient(session, copy, reason === "lang" ? "ja" : "ko");
    if (reason === "path") h.context.window.location.pathname = "/kpopface/";
    if (reason === "expired") copy.set(draftKey, JSON.stringify({ ...JSON.parse(copy.get(draftKey)), expires: Date.now() - 1 }));
    const pending = Promise.withResolvers();
    confirmDraft(h, pending.promise);
    if (reason === "missing") delete h.auth.consumeLoginReturn;
    await h.ready();
    if (reason === "other") await h.auth.notify(other);
    if (reason === "relogin") { await h.auth.notify(guest); await h.auth.notify(member); }
    pending.resolve(reason === "wrongUser" ? cancelled : reason === "negative" ? { loginCompleted: false, loginCancelled: false } :
      reason === "malformed" ? { loginCompleted: "true" } : completed);
    await tick();
    assert.equal(h.node("cmt-content").value, "", reason);
    assert.equal(vm.runInContext("replyingToId", h.context), null, reason);
    assert.equal(h.writes.length + copy.size, 0);
  }
});

test("a removed parent cannot silently turn the restored reply into a root comment", async () => {
  const { storage } = await composeGuest();
  const h = returnClient(member, storage, "ko");
  const send = h.auth.comment;
  h.auth.comment = (...args) => args[1] === "list" ? { ...page, comments: [] } : send(...args);
  confirmDraft(h, completed);
  await h.ready();
  assert.equal(h.node("cmt-content").value, "  Keep\nthis text  ");
  assert.equal(h.node("comment-status").hidden, false);
  assert.equal(h.node("comment-status").textContent, h.context.t("parent_missing"));
  await h.context.postComment();
  assert.equal(h.writes.length, 0);
  assert.equal(h.node("comment-status").textContent, h.context.t("parent_missing"));
});

test("an interrupted list and repeated focus reuse one approval without overriding a newer draft", async () => {
  for (const mode of ["root", "retry", "typed", "unfocused"]) {
    const { storage } = await composeGuest({ reply: mode !== "root" });
    const h = returnClient(member, storage, "ko");
    const approval = Promise.withResolvers();
    confirmDraft(h, approval.promise);
    const list = h.auth.comment;
    h.auth.comment = async () => { throw Error("Offline"); };
    await h.ready();
    assert.equal(h.node("comment-read-error").hidden, false);
    h.auth.comment = list;
    if (mode === "typed") {
      h.node("cmt-content").value = "New";
      h.node("cmt-content").oninput();
    }
    if (mode === "unfocused") h.doc.hasFocus = () => false;
    if (mode !== "root") await h.node("comment-read-retry").onclick();
    approval.resolve(completed);
    await tick();
    if (mode === "unfocused") {
      assert.equal(h.node("cmt-content").value, "");
      h.doc.hasFocus = () => true;
      h.events.get("focus")();
      await tick();
    }
    assert.equal(h.node("cmt-content").value, mode === "typed" ? "New" : "  Keep\nthis text  ");
    assert.equal(h.checks, 1);
    assert.equal(h.writes.length, 0);
  }
});

test("the profile setup action retains input and never writes before a second explicit submit", async () => {
  const h = returnClient({ ...member, nickname: null }, new Map());
  let setup = 0;
  const query = h.doc.querySelector;
  h.doc.querySelector = selector => selector === "moony-studio-header" ? {
    shadowRoot: { querySelector: () => ({ shadowRoot: { getElementById: () => ({ click() { setup++; } }) } }) },
  } : query(selector);
  await h.ready();
  h.fill();
  await h.context.postComment();
  assert.equal(setup, 1);
  h.auth.session = async () => member;
  await h.auth.notify(member);
  assert.equal(h.node("cmt-content").value, " Draft ");
  assert.equal(h.logins.length + h.writes.length, 0);
  await h.context.postComment();
  assert.equal(h.writes.length, 1);
});

test("a second approval cannot see a returned reply or the parked root draft", async () => {
  const { storage } = await composeGuest();
  const h = returnClient(member, storage, "ko");
  confirmDraft(h, completed);
  await h.ready();
  assert.equal(h.node("cmt-content").value, "  Keep\nthis text  ");
  await h.auth.notify(guest);
  await h.auth.notify(member);
  h.context.cancelReply();
  assert.equal(h.node("cmt-content").value, "");
  assert.equal(h.node("comment-status").textContent, "");
  assert.equal(h.checks, 1);
  assert.equal(h.writes.length, 0);
});

test("window focus during a pending submission cannot unlock a second create", async () => {
  const h = returnClient(member, new Map());
  await h.ready();
  h.fill();
  const list = h.auth.comment;
  const pending = Promise.withResolvers();
  let requests = 0;
  h.auth.comment = (...args) => {
    if (args[1] === "list") return list(...args);
    requests++;
    return pending.promise;
  };
  const started = h.context.postComment();
  await tick();
  h.events.get("focus")();
  await tick();
  const duplicate = h.context.postComment();
  await tick();
  assert.equal(requests, 1);
  pending.resolve({ id: 32 });
  await Promise.all([started, duplicate]);
  assert.equal(h.node("comment-submit").disabled, false);
  assert.equal(h.node("cmt-content").value, "");
});
