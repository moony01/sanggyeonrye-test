const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");
const { syntheticCommentJs } = require("./emergency-comment-candidate");

const appSource = syntheticCommentJs(fs.readFileSync(require.resolve("../static/js/comment.js"), "utf8"));

function loadCommentClient(client) {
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
        closest() { return null; },
        before() {},
        focus() {},
      });
    }
    return nodes.get(id);
  };
  const context = vm.createContext({
    window: { addEventListener() {} },
    document: {
      addEventListener(type, listener) { listeners.set(type, listener); },
      getElementById: node,
      documentElement: { lang: "en" },
      readyState: "loading",
      activeElement: node("active"),
    },
    alert: (message) => alerts.push(message),
    prompt: () => prompts.shift(),
    injectedClient: client,
  });
  vm.runInContext(appSource, context);
  vm.runInContext("supabaseClient = injectedClient", context);
  return { context, node, alerts, prompts, listeners };
}

test("public reads omit the password, report a failure and retry only the list", async () => {
  const requests = [];
  const results = [
    { error: { message: "synthetic page failure" } },
    { data: [{ id: 21 }], count: 12 },
    { data: [{ id: 22, parent_id: 21 }] },
  ];
  const { context, node } = loadCommentClient({
    from(table) {
      assert.equal(table, "sgt_comments");
      const result = results.shift();
      const request = { sort: [] };
      requests.push(request);
      return {
        select(fields, options) {
          request.fields = fields.split(", ");
          request.count = options?.count;
          return this;
        },
        is(field, value) { request.filter = [field, value]; return this; },
        in(field, values) { request.filter = [field, ...values]; return this; },
        order(field, options) { request.sort.push([field, options.ascending]); return this; },
        range(from, to) { request.range = [from, to]; return Promise.resolve(result); },
        then(resolve) { return Promise.resolve(result).then(resolve); },
      };
    },
  });
  const rendered = [];
  context.renderCommentPage = (...args) => rendered.push(args);
  await context.fetchComments(2);
  assert.equal(node("comment-read-error").hidden, false);
  assert.equal(rendered.length, 0);
  await node("comment-read-retry").onclick();
  assert.equal(node("comment-read-error").hidden, true);
  assert.equal(rendered.length, 1);
  assert.deepEqual(rendered[0], [[{ id: 21 }], [{ id: 22, parent_id: 21 }], 12, 2]);
  assert.equal(requests[1].count, "exact");
  assert.deepEqual(requests[1].range, [10, 19]);
  assert.deepEqual(requests[1].sort, [["created_at", false], ["id", false]]);
  assert.deepEqual(requests[2].filter, ["parent_id", 21]);
  assert.deepEqual(requests[2].sort, [["created_at", true], ["id", true]]);
  assert.ok(requests.every(({ fields }) => fields.includes("deleted_at") && !fields.includes("password")));
});

test("a removed last page returns to the last remaining page", async () => {
  const requested = [];
  const { context } = loadCommentClient({
    from() {
      return {
        select() { return this; },
        is() { return this; },
        order() { return this; },
        range(from, to) { requested.push([from, to]); return { data: [], count: 0 }; },
      };
    },
  });
  const rendered = [];
  context.renderCommentPage = (...args) => rendered.push(args);
  await context.fetchComments(2);
  assert.deepEqual(requested, [[10, 19], [0, 9]]);
  assert.equal(rendered[0][3], 1);
});

test("a deleted parent hides its details and the other reply keeps its menu", () => {
  const { context, node } = loadCommentClient({});
  const parent = {
    id: 1, deleted_at: "2026-01-01T00:00:00Z",
    nickname: "Obsolete name", content: "Obsolete content",
  };
  const child = {
    id: 2, parent_id: 1, created_at: "2026-01-01T00:01:00Z",
    nickname: "Reply author", content: "Reply remains",
  };
  context.renderComments([parent], [child]);
  const html = node("comment-list").innerHTML;
  assert.match(html, /This comment was deleted/);
  assert.match(html, /Reply remains/);
  assert.match(html, /handleDelete\(2\)/);
  assert.doesNotMatch(html, /Obsolete|handleDelete\(1\)|startReply\(1/);
});

function mountManagementMenus(harness) {
  const { context, node } = harness;
  const menus = [31, 32].map((id) => {
    const attributes = new Map([["aria-controls", "menu-" + id], ["aria-expanded", "false"]]);
    const classes = new Set();
    const dropdown = node("menu-" + id);
    dropdown.classList = {
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); },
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
      focus() { context.document.activeElement = trigger; },
    };
    return { trigger, dropdown, menuItem };
  });
  context.document.querySelectorAll = (selector) => {
    assert.equal(selector, '.btn-more[aria-expanded="true"]');
    return menus.map(({ trigger }) => trigger)
      .filter((trigger) => trigger.getAttribute("aria-expanded") === "true");
  };
  return menus;
}

function assertMenu(menu, open) {
  assert.equal(menu.trigger.getAttribute("aria-expanded"), String(open));
  assert.equal(menu.dropdown.classList.contains("show"), open);
}

test("root and reply render collapsed controls and Escape restores the exact trigger", () => {
  const harness = loadCommentClient({});
  const { context, listeners } = harness;
  const [root, reply] = mountManagementMenus(harness);
  const comment = { created_at: "2026-01-01T00:00Z", nickname: "Fixture", content: "Fixture" };
  assert.match(context.renderSingleComment({ ...comment, id: 31 }), /aria-expanded="false" aria-controls="menu-31"/);
  assert.match(context.renderSingleComment({ ...comment, id: 32 }, true), /aria-expanded="false" aria-controls="menu-32"/);
  assert.ok(listeners.has("keydown"), "the menu has an Escape dismissal path");

  for (const [menu, target] of [[root, root.trigger], [reply, reply.menuItem]]) {
    context.toggleMenu({ currentTarget: menu.trigger, stopPropagation() {} });
    assertMenu(menu, true);
    context.document.activeElement = target;
    let prevented = false;
    listeners.get("keydown")({ key: "Escape", target, preventDefault() { prevented = true; } });
    assert.ok(prevented);
    assertMenu(menu, false);
    assert.equal(context.document.activeElement, menu.trigger);
  }
});

test("switching, toggling again and an outside click keep expanded state in sync", () => {
  const harness = loadCommentClient({});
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
  listeners.get("keydown")({ key: "Escape", target: outside, preventDefault() { assert.fail(); } });
  assertMenu(root, true);
  listeners.get("click")({ target: outside });
  assertMenu(root, false);
  assert.equal(context.document.activeElement, outside);
});

test("reply cancellation returns focus to its own trigger", () => {
  const { context, node } = loadCommentClient({});
  const textarea = node("cmt-content");
  const trigger = {
    isConnected: true,
    closest: () => ({ querySelector: () => ({ textContent: "Fixture author" }) }),
    focus() { context.document.activeElement = trigger; },
  };
  node("comment-31").querySelector = () => trigger;
  textarea.focus = () => { context.document.activeElement = textarea; };
  context.startReply(31, trigger);
  assert.equal(context.document.activeElement, textarea);
  assert.equal(node("reply-indicator").style.display, "flex");
  context.cancelReply();
  assert.equal(context.document.activeElement, trigger);
  assert.equal(node("reply-indicator").style.display, "none");
});

test("canceling either password prompt leaves the open menu and its focused item alone", async () => {
  const harness = loadCommentClient({ rpc() { assert.fail("cancel must not send a write"); } });
  const { context, prompts } = harness;
  const [root] = mountManagementMenus(harness);
  context.toggleMenu({ currentTarget: root.trigger, stopPropagation() {} });
  context.document.activeElement = root.menuItem;
  prompts.push(null, null);
  await context.handleEdit(31, "Existing content");
  await context.handleDelete(31);
  assert.equal(prompts.length, 0);
  assertMenu(root, true);
  assert.equal(context.document.activeElement, root.menuItem);
});

test("cancel, rejection and transport failure never auto-retry deletion", async () => {
  const requests = [];
  const results = [{ data: false }, { error: new Error("synthetic failure") }, { data: true }];
  const { context, prompts, alerts } = loadCommentClient({
    rpc(name, payload) { requests.push([name, payload.row_id]); return results.shift(); },
  });
  const pages = [];
  context.fetchComments = async (page) => { pages.push(page); };
  vm.runInContext("currentCommentPage = 2", context);

  prompts.push(null, "wrong-fixture", "reply-fixture", "reply-fixture");
  await context.handleDelete(2);
  assert.equal(requests.length, 0);
  await context.handleDelete(2);
  await context.handleDelete(2);
  assert.equal(requests.length, 2);
  assert.deepEqual(pages, []);
  await context.handleDelete(2);
  assert.deepEqual(requests, Array(3).fill(["delete_sgt_comment", 2]));
  assert.deepEqual(pages, [2]);
  assert.equal(alerts.at(-1), "Comment deleted.");
});

test("editing requires explicit valid input and refreshes only after success", async () => {
  const requests = [];
  const { context, prompts } = loadCommentClient({
    rpc(name, payload) {
      requests.push([name, payload.row_id, payload.new_content]);
      return { data: true };
    },
  });
  const pages = [];
  context.fetchComments = async (page) => { pages.push(page); };
  prompts.push(null, "reply-fixture", null, "reply-fixture", "x".repeat(501), "reply-fixture", " New reply ");
  for (let attempt = 0; attempt < 4; attempt++) await context.handleEdit(2, "Old reply");
  assert.deepEqual(requests, [["update_sgt_comment", 2, "New reply"]]);
  assert.deepEqual(pages, [1]);
});

test("fresh root and reply inserts use the existing write-only return behavior", async () => {
  const parents = [];
  const { context, node } = loadCommentClient({
    from(table) {
      assert.equal(table, "sgt_comments");
      return {
        insert([payload]) {
          assert.equal(payload.nickname, "Fixture");
          assert.equal(payload.content, "Synthetic content");
          assert.equal(payload.password, "local-fixture");
          parents.push(payload.parent_id);
          return {};
        },
      };
    },
  });
  context.fetchComments = async () => {};
  function fillComment() {
    node("cmt-nickname").value = "Fixture";
    node("cmt-content").value = "Synthetic content";
    node("cmt-password").value = "local-fixture";
  }
  fillComment();
  await context.postComment();
  vm.runInContext("replyingToId = 21", context);
  fillComment();
  await context.postComment();
  assert.deepEqual(parents, [null, 21]);
});
