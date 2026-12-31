// node --test tests/face-results.test.js
// The real upload, prediction, result UI and login hooks run against isolated,
// synthetic inputs. No model downloads, network calls or browser credentials.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const file = path => join(__dirname, "..", path);
const source = path => readFileSync(file(path), "utf8");
const tick = () => new Promise(resolve => setImmediate(resolve));
const testId = "sanggyeonrye-test";
const profile = "/auth/profile#test-results";
const result = { testId, resultType: "reject", displayName: "문전박대상", completionId: "completion-1" };
const saved = { status: "saved", savedAt: "2026-12-29T01:00:00Z" };
const labels = {
  ko: ["프리패스상", "문전박대상"], en: ["Free Pass Type", "Rejected Type"],
  ja: ["フリーパス相", "門前払い相"], zh: ["通行证相", "拒之门外相"],
  vi: ["Tướng Đỗ Ngay", "Tướng Bị Từ Chối"], id: ["Tipe Lolos", "Tipe Ditolak"],
};
const profileNames = {
  ko: "내 정보에서 보기", en: "View in My profile", ja: "マイページで見る",
  zh: "在个人资料中查看", vi: "Xem trong hồ sơ", id: "Lihat di profil saya",
};

function checkProfileLink(p, lang) {
  assert.equal(p.message.children.length, 0, "the live region only contains status text");
  const links = p.node(".result-actions").children.filter(child => child.localName === "a");
  assert.equal(links.length, lang ? 1 : 0);
  if (!lang) return;
  assert.equal(links[0].textContent, profileNames[lang]);
  assert.equal(links[0].href, profile);
  assert.ok(!links[0].target || links[0].target === "_self");
  assert.equal(links[0].hasAttribute("tabindex"), false);
}

function events(target = {}) {
  const listeners = {};
  target.addEventListener = (name, fn) => (listeners[name] ??= []).push(fn);
  target.dispatchEvent = e => {
    for (const fn of listeners[e.type] ?? []) fn(e);
    return true;
  };
  return target;
}

async function page({ lang = "ko", save = () => saved, login = () => {}, resume = () => null, client, auth, storage = new Map() } = {}) {
  const calls = { save: [], login: [], resume: [], navigation: [], discard: [], predictions: 0, ids: 0 };
  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, events({
      id, value: "", style: {}, children: [], checked: false,
      get textContent() { return this.text ?? ""; },
      set textContent(value) { this.text = value; this.children = []; },
      classList: { remove() {}, add() {} },
      setAttribute(name, value) { this[name] = value; },
      hasAttribute(name) { return Object.hasOwn(this, name); },
      removeAttribute(name) { delete this[name]; },
      replaceChildren(...items) { this.children = items; },
      append(...items) { this.children.push(...items); },
      prepend(item) {
        item.remove();
        this.children.unshift(item);
        item.parentElement = this;
      },
      remove() {
        if (!this.parentElement) return;
        this.parentElement.children = this.parentElement.children.filter(item => item !== this);
        this.parentElement = null;
      },
      appendChild(item) { this.append(item); },
      focus() { doc.activeElement = this; },
      click() { if (!this.disabled && !this.hidden) this.dispatchEvent({ type: "click" }); },
      async decode() {},
    }));
    return nodes.get(id);
  }
  const doc = events({
    readyState: "loading", documentElement: { lang }, body: node("body"),
    getElementById: id => id === "ad-loading-slot" ? null : node(id),
    createElement: localName => Object.assign(node(Symbol()), { localName }),
    querySelector: node, querySelectorAll: () => [],
  });
  node("result-area").style.display = "none";
  node("result-save-action").hidden = true;
  const pathname = "/" + testId + "/" + (lang === "ko" ? "" : lang + "/");
  let clear;
  const ctx = vm.createContext(events({
    document: doc, Event, clearInterval, setInterval: () => 1, setTimeout: queueMicrotask,
    location: {
      pathname, href: "http://127.0.0.1" + pathname,
      assign: url => calls.navigation.push(url),
      replace: url => calls.navigation.push(url), reload: () => calls.navigation.push("reload"),
    },
    sessionStorage: {
      getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    MoonyAuth: auth,
    MoonyFaceResults: {
      createCompletionId: () => "completion-" + ++calls.ids,
      onClear(callback) { clear = callback; return () => { clear = null; }; },
      save(value) { calls.save.push(structuredClone(value)); return save(value); },
      login(value) { calls.login.push(structuredClone(value)); return login(value); },
      resume(app) { calls.resume.push(app); return resume(app); },
      discard(...args) { calls.discard.push(args); },
    },
    FileReader: class { readAsDataURL() { this.onload({ target: { result: "data:image/png;base64,synthetic" } }); } },
    $(selector) {
      const targets = selector.split(", ").map(s => node(s.replace(/^#/, "")));
      return {
        show() { targets.forEach(el => { el.style.display = "block"; }); },
        hide() { targets.forEach(el => { el.style.display = "none"; }); },
        attr(key, value) { targets.forEach(el => { el[key] = value; }); },
        css() {}, text() {},
      };
    },
  }));
  ctx.window = ctx;
  if (client) {
    delete ctx.MoonyFaceResults;
    Object.assign(ctx, { top: ctx, fetch: client.fetch, crypto, AbortSignal, TextEncoder, TextDecoder, atob, btoa });
    vm.runInContext(client.source, ctx);
  }
  function run(script) { vm.runInContext(source(script), ctx, { filename: script }); }
  run(client ? "_site/static/js/app.js" : "static/js/app.js");
  run(client ? "_site/static/js/result-save.js" : "static/js/result-save.js");
  doc.dispatchEvent({ type: "DOMContentLoaded" });
  await tick();

  return {
    ctx, node, calls, storage, run, clear: () => clear(),
    action: node("result-save-action"), message: node("result-save-status"),
    async analyze(type = "reject", male = true) {
      node("gender").checked = male;
      ctx.tmImage = { load: async (...urls) => {
        calls.model = urls;
        return {
          predict: async () => {
            calls.predictions++;
            return [
              { className: type === "reject" ? "freepass" : "reject", probability: 0.24 },
              { className: type === "reject" ? "상견례 문전박대상" : "프리패스상", probability: 0.76 },
            ];
          },
        };
      } };
      const input = node(".file-upload-input");
      input.files = [{ name: "synthetic.png" }];
      ctx.readURL(input);
      await tick();
    },
  };
}

test("all locales load the shared client and one result action without replacing the photo retry", () => {
  const layout = source("_layouts/default.html");
  assert.match(layout, /\/auth\/sgt\.js/);
  assert.match(layout, /src="\/static\/js\/moony-face-results\.js\?v=6e41f6ecbccc".*static\/js\/result-save\.js/s);
  const area = source("_includes/result-area.html");
  assert.match(area, /id="result-save-status"[^>]*role="status"/);
  assert.equal(area.match(/id="result-save-action"/g)?.length, 1);
  assert.match(area, /onclick="removeUpload\(\)"/);
  for (const lang of Object.keys(labels)) {
    assert.match(source((lang === "ko" ? "" : lang + "/") + "index.html"), /include result-area.html/);
  }
});

for (const [lang, titles] of Object.entries(labels)) {
  test(lang + " saves the visible top title once, without photo, gender, nickname or scores", async () => {
    for (const [i, resultType] of ["freepass", "reject"].entries()) {
      const p = await page({ lang });
      await p.analyze(resultType, i === 1);
      assert.equal(p.node("result-title").textContent, titles[i]);
      assert.equal(p.node("result-percent").textContent, "76%");
      assert.equal(p.node("agency-ranking-list").children.length, 2);
      const base = "https://teachablemachine.withgoogle.com/models/" + (i ? "8foToA5zL/" : "9zyVty-0p/");
      assert.deepEqual(p.calls.model, [base + "model.json", base + "metadata.json"]);
      assert.deepEqual(p.calls.save, [{ ...result, resultType, displayName: titles[i] }]);
      assert.equal(p.calls.ids, 1);
      assert.equal(p.storage.size, 0);
      assert.equal(p.action.hidden, true);
      assert.ok(p.message.textContent);
      checkProfileLink(p, lang);
      assert.deepEqual(p.calls.navigation, []);
    }
  });
}

test("the profile link only follows a confirmed save and disappears on a new attempt or logout", async () => {
  let outcome = "saved", finish;
  const p = await page({ save: () => outcome === "pending"
    ? new Promise(resolve => { finish = resolve; }) : { status: outcome } });
  checkProfileLink(p);
  await p.analyze();
  checkProfileLink(p, "ko");
  await p.analyze("freepass");
  checkProfileLink(p, "ko");
  outcome = "pending";
  await p.analyze();
  checkProfileLink(p);
  finish({ status: "failed" });
  await tick();
  checkProfileLink(p);
  p.action.click();
  checkProfileLink(p);
  finish(saved);
  await tick();
  checkProfileLink(p, "ko");
  p.clear();
  checkProfileLink(p);
  assert.deepEqual(p.calls.navigation, []);
});

test("guest sees the result first, explicitly starts login once and can retry a failed launch", async () => {
  let launches = 0;
  const p = await page({ save: () => ({ status: "guest" }), login: () => {
    if (!launches++) return { status: "failed" };
  } });
  await p.analyze();
  assert.equal(p.node("result-area").style.display, "block");
  assert.equal(p.action.textContent, "로그인하고 결과 저장");
  checkProfileLink(p);
  assert.deepEqual(p.calls.login, []);
  p.action.click();
  p.action.click();
  await tick();
  assert.deepEqual(p.calls.login, [result]);
  checkProfileLink(p);
  p.action.click();
  await tick();
  assert.deepEqual(p.calls.login, [result, result]);
  assert.deepEqual(p.calls.save, [result]);
  assert.deepEqual(p.calls.navigation, []);
});

test("lost response keeps one ID and updates only the synthetic member's latest row once", async () => {
  const rows = new Map([["other", "unchanged"]]);
  const seen = new Set();
  const p = await page({ save(value) {
    if (!seen.has(value.completionId)) {
      seen.add(value.completionId);
      rows.set("member", value.displayName);
      throw Error("response lost");
    }
    return saved;
  } });
  await p.analyze();
  assert.equal(p.node("result-title").textContent, result.displayName);
  assert.match(p.action.textContent, /다시/);
  p.action.click();
  p.action.click();
  await tick();
  assert.deepEqual(p.calls.save, [result, result]);
  assert.equal(p.calls.predictions, 1);
  assert.deepEqual([...rows], [["other", "unchanged"], ["member", result.displayName]]);
  assert.equal(seen.size, 1);
  assert.deepEqual(p.calls.navigation, []);
  assert.equal(p.action.hidden, true);
});

for (const origin of ["auto", "login"]) {
  test(origin + " resume saves through the shared client only, redirecting only after requested login", async () => {
    const p = await page({ resume: () => ({ result, origin, ...saved }) });
    assert.deepEqual(p.calls.resume, [testId]);
    assert.equal(p.calls.ids, 0);
    assert.deepEqual(p.calls.save, []);
    assert.deepEqual(p.calls.navigation, origin === "login" ? [profile] : []);
    if (origin === "auto") assert.equal(p.node("result-title").textContent, result.displayName);
  });

  test(origin + " failed resume retries the same ID without reanalysis", async () => {
    const p = await page({ resume: () => ({ result, origin, status: "failed" }) });
    assert.equal(p.node("result-title").textContent, result.displayName);
    assert.deepEqual(p.calls.save, []);
    p.action.click();
    p.action.click();
    await tick();
    assert.deepEqual(p.calls.save, [result]);
    assert.deepEqual(p.calls.navigation, origin === "login" ? [profile] : []);
    assert.equal(p.calls.predictions, 0);
    assert.equal(p.calls.ids, 0);
  });
}

test("cancel returns to a localized result and allows explicit login without recreating scores", async () => {
  const translated = { ...result, displayName: labels.ja[1] };
  const p = await page({ lang: "ja", resume: () => ({ result: translated, origin: "login", status: "cancelled" }) });
  assert.equal(p.node("result-area").style.display, "block");
  assert.equal(p.node("result-title").textContent, labels.ja[1]);
  checkProfileLink(p);
  assert.equal(p.node("result-percent").textContent, "");
  assert.equal(p.node("agency-ranking-list").children.length, 0);
  assert.deepEqual(p.calls.save, []);
  assert.deepEqual(p.calls.login, []);
  assert.deepEqual(p.calls.navigation, []);
  assert.deepEqual(p.calls.discard, []);
  p.action.click();
  await tick();
  assert.deepEqual(p.calls.login, [translated]);
});

test("unverified resume offers only session recovery, never a previous title, save or login", async () => {
  let online = false;
  const p = await page({ resume: () => online ? { result, origin: "login", ...saved }
    : { origin: "login", status: "failed" } });
  assert.equal(p.node("result-title").textContent, "");
  assert.match(p.action.textContent, /다시/);
  assert.doesNotMatch(p.action.textContent, /저장|로그인/);
  checkProfileLink(p);
  assert.deepEqual(p.calls.navigation, []);
  online = true;
  p.action.click();
  p.action.click();
  await tick();
  assert.deepEqual(p.calls.resume, [testId, testId]);
  assert.deepEqual(p.calls.save, []);
  assert.deepEqual(p.calls.login, []);
  assert.deepEqual(p.calls.navigation, [profile]);
});

test("unverified BFCache return conceals the live summary and retry clears an expired handoff", async () => {
  let offline = false;
  const p = await page({ resume: () => offline ? { origin: "auto", status: "failed" } : null });
  await p.analyze();
  offline = true;
  p.ctx.dispatchEvent({ type: "pagehide", persisted: true });
  p.ctx.dispatchEvent({ type: "pageshow", persisted: true });
  await tick();
  assert.equal(p.node("result-title").textContent, "");
  assert.equal(p.ctx.currentPredictions.length, 0);
  offline = false;
  p.action.click();
  await tick();
  assert.equal(p.node("result-area").style.display, "none");
  assert.equal(p.action.hidden, true);
  assert.deepEqual(p.calls.save, [result]);
});

for (const outcome of ["saved", "changed", "failed"]) {
  test("BFCache hides the previous title before verification: " + outcome, async () => {
    let finish, returning = false;
    const p = await page({
      resume: () => returning ? new Promise(resolve => { finish = resolve; }) : null,
    });
    await p.analyze();
    assert.equal(p.node("result-title").textContent, "문전박대상");
    assert.match(p.message.textContent, /저장했어요/);
    checkProfileLink(p, "ko");
    returning = true;
    p.clear(); // The shared client invokes onClear synchronously on member pagehide.
    assert.equal(p.node("result-title").textContent, "");
    assert.equal(p.message.textContent, "");
    checkProfileLink(p);
    assert.equal(p.node("face-image").src, undefined);
    p.ctx.dispatchEvent({ type: "pagehide", persisted: true });
    assert.equal(p.node("result-title").textContent, "");
    p.ctx.dispatchEvent({ type: "pageshow", persisted: true });
    await tick();
    assert.equal(p.node("result-area").style.display, "none");
    assert.equal(p.node("result-title").textContent, "");
    assert.equal(p.action.hidden, true);
    assert.equal(p.ctx.currentPredictions.length, 0);
    checkProfileLink(p);
    finish(outcome === "saved" ? { origin: "auto", result, ...saved } : { origin: "auto", status: outcome });
    await tick();
    assert.equal(p.node("result-title").textContent, outcome === "saved" ? "문전박대상" : "");
    assert.equal(p.action.textContent, outcome === "failed" ? "다시 확인하기" : "");
    checkProfileLink(p, outcome === "saved" ? "ko" : null);
    assert.equal(p.node("result-area").style.display, outcome === "changed" ? "none" : "block");
    assert.deepEqual(p.calls.save, [result]);
    assert.deepEqual(p.calls.resume, [testId, testId]);
    assert.deepEqual(p.calls.login, []);
    assert.deepEqual(p.calls.discard, []);
    assert.deepEqual(p.calls.navigation, []);
  });
}

test("BFCache during a session retry restores the verified view and ignores the old response", async () => {
  let finish, checks = 0;
  const p = await page({ resume() {
    if (++checks === 1) return { origin: "auto", status: "failed" };
    if (checks === 2) return new Promise(resolve => { finish = resolve; });
    return { origin: "auto", result, ...saved };
  } });
  p.action.click();
  p.ctx.dispatchEvent({ type: "pagehide", persisted: true });
  p.ctx.dispatchEvent({ type: "pageshow", persisted: true });
  finish({ origin: "login", result, ...saved });
  await tick();
  assert.equal(p.node("result-area").hasAttribute("data-recovering"), false);
  assert.equal(p.node("result-title").textContent, result.displayName);
  assert.deepEqual(p.calls.navigation, []);
  assert.deepEqual(p.calls.save, []);
});

test("BFCache login return is consumed once, including repeated pageshow while resuming", async () => {
  let finish, returning = false;
  const p = await page({ save: () => ({ status: "guest" }), resume: () =>
    returning ? new Promise(resolve => { finish = resolve; }) : null });
  await p.analyze();
  p.action.click();
  await tick();
  returning = true;
  p.ctx.dispatchEvent({ type: "pagehide", persisted: true });
  p.ctx.dispatchEvent({ type: "pageshow", persisted: true });
  p.ctx.dispatchEvent({ type: "pageshow", persisted: true });
  await tick();
  assert.deepEqual(p.calls.resume, [testId, testId]);
  finish({ origin: "login", result, ...saved });
  await tick();
  assert.deepEqual(p.calls.save, [result]);
  assert.deepEqual(p.calls.navigation, [profile]);
});

test("logout, account switch and discard invalidate the in-flight retry before a late success", async () => {
  for (const mode of ["clear", "changed", "retry-photo"]) {
    let finish;
    const p = await page({
      resume: () => ({ result, origin: "login", status: "failed" }),
      save: () => new Promise(resolve => { finish = resolve; }),
    });
    p.action.click();
    await tick();
    if (mode === "clear") p.clear();
    if (mode === "retry-photo") p.ctx.removeUpload();
    finish(mode === "changed" ? { status: "changed" } : saved);
    await tick();
    p.action.click();
    assert.deepEqual(p.calls.save, [result]);
    assert.deepEqual(p.calls.navigation, mode === "retry-photo" ? ["reload"] : []);
    assert.deepEqual(p.calls.discard, mode === "retry-photo" ? [[testId, result.completionId]] : []);
    if (mode !== "retry-photo") {
      assert.equal(p.node("result-title").textContent, "");
      assert.equal(p.node("result-area").style.display, "none");
    }
  }
});

test("normal reload recovers the same ID, explicit photo retry returns to the upload", async () => {
  let pending;
  const p = await page({ save(value) { pending = structuredClone(value); return { status: "failed" }; } });
  await p.analyze();
  p.ctx.dispatchEvent({ type: "pagehide", persisted: false });
  assert.deepEqual(p.calls.discard, []);
  const reload = await page({ resume: () => ({ result: pending, origin: "auto", status: "failed" }) });
  reload.action.click();
  await tick();
  assert.deepEqual(reload.calls.save, [result]);
  reload.ctx.removeUpload();
  assert.deepEqual(reload.calls.discard, [[testId, result.completionId]]);
  assert.deepEqual(reload.calls.navigation, ["reload"]);
});

test("stale and invalid saves cannot overwrite a newer result or navigate", async () => {
  for (const status of ["stale", "invalid"]) {
    const p = await page({ save: () => ({ status }) });
    await p.analyze();
    assert.equal(p.action.hidden, true);
    assert.ok(p.message.textContent);
    checkProfileLink(p);
    assert.deepEqual(p.calls.navigation, []);
  }
});

test("late resume and a repeated completion cannot replace or resubmit a fresh analysis", async () => {
  let finish;
  const p = await page({ resume: () => new Promise(resolve => { finish = resolve; }) });
  await p.analyze("freepass");
  p.ctx.completeAnalysis();
  finish({ result, origin: "login", ...saved });
  await tick();
  assert.equal(p.calls.ids, 1);
  assert.equal(p.calls.save.length, 1);
  assert.equal(p.node("result-title").textContent, "프리패스상");
  assert.deepEqual(p.calls.navigation, []);
});

test("session lookup failure does not offer login until the retry confirms guest status", async () => {
  let offline = true;
  const p = await page({ save: () => ({ status: offline ? "failed" : "guest" }) });
  await p.analyze();
  assert.match(p.action.textContent, /다시/);
  offline = false;
  p.action.click();
  await tick();
  assert.equal(p.action.textContent, "로그인하고 결과 저장");
  assert.deepEqual(p.calls.save, [result, result]);
  assert.deepEqual(p.calls.login, []);
});

test("account change clears the live file and scores, and cancels an unfinished analysis", async () => {
  const p = await page({ save: () => ({status: "failed"}) });
  await p.analyze();
  p.clear();
  p.action.click();
  assert.equal(p.node("face-image").src, undefined);
  assert.equal(p.node("analyzing-image").src, undefined);
  assert.equal(p.node("result-percent").textContent, "");
  assert.equal(p.ctx.currentPredictions.length, 0);
  const next = p.analyze();
  p.clear();
  await next;
  assert.equal(p.node("result-area").style.display, "none");
  assert.deepEqual(p.calls.save, [result]);
});

test("a return for another test, an invalid display name or a missing result cannot redirect", async () => {
  for (const entry of [null, {...result, testId: "kpopface"}, {...result, displayName: "unrecognized"}]) {
    const p = await page({resume: () => ({result: entry, origin: "login", ...saved})});
    assert.equal(p.node("result-area").style.display, "none");
    assert.deepEqual(p.calls.navigation, []);
    assert.deepEqual(p.calls.save, []);
  }
});

test("ordinary sign-in or cancellation restores the local result without issuing another save", async () => {
  const guest = await page({ save: () => ({ status: "guest" }) });
  await guest.analyze();
  guest.run("static/js/comment.js");
  guest.ctx.saveReturn({ detail: { app: testId, lang: "ko" } });
  assert.equal(guest.storage.size, 1);
  assert.ok(!JSON.stringify([...guest.storage]).includes("data:image"));
  const returned = await page({ storage: guest.storage });
  returned.run("static/js/comment.js");
  returned.ctx.consumeReturn();
  assert.equal(returned.node("result-title").textContent, result.displayName);
  assert.equal(returned.node("result-percent").textContent, "76%");
  assert.equal(returned.node("face-image").src, undefined);
  assert.equal(returned.calls.ids, 0);
  assert.deepEqual(returned.calls.save, []);
  assert.deepEqual(returned.calls.navigation, []);
  checkProfileLink(returned);
});

test("a model load failure cannot create or send a result", async () => {
  const p = await page();
  let errors = 0;
  p.ctx.alert = () => errors++;
  p.ctx.tmImage = { load() { throw Error("unavailable"); } };
  p.ctx.readURL({ files: [{}] });
  await tick();
  assert.equal(errors, 1);
  assert.equal(p.node("result-area").style.display, "none");
  assert.equal(p.calls.ids, 0);
  assert.deepEqual(p.calls.save, []);
});

test("a viewer switch during model loading cancels the photo before the first save", async () => {
  let change;
  const p = await page({ auth: { subscribe(fn) {
    change = fn;
    fn({ user: { id: "first" } });
    return () => {};
  } } });
  const analyzing = p.analyze();
  change({ user: { id: "second" } });
  await analyzing;
  assert.equal(p.calls.ids, 0);
  assert.deepEqual(p.calls.save, []);
  assert.equal(p.node("face-image").src, undefined);
  assert.equal(p.node("result-title").textContent, "");
});

// Optional second pass on the built pages with the actual home client.
// The simulated endpoints deliberately expose only whitelisted evidence.
if (process.env.FACE_CLIENT) {
  const { createHash } = require("node:crypto");
  const source = readFileSync(process.env.FACE_CLIENT, "utf8");
  const hash = createHash("sha256").update(source).digest("hex");
  const waitUntil = async predicate => {
    for (let i = 0; i < 100 && !predicate(); i++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.ok(predicate());
  };

  function sandbox(member) {
    const requests = [], receipts = new Set(), rows = new Map(), violations = [];
    const client = { source, member, requests, receipts, rows, violations, async fetch(path, options) {
      const viewer = client.member;
      const response = data => Response.json(data, { headers: { "X-Moony-Session": viewer || "" } });
      if (options.cache !== "no-store" || options.mode !== "same-origin" ||
          /data:image|synthetic.png|base64|percent|probability/.test(JSON.stringify([path, options]))) {
        violations.push("invalid cache policy or unexpected image or analysis data");
        throw Error("invalid request");
      }
      if (path === "/auth/session" && !options.body) return response({ user: viewer ? { id: viewer } : null });
      const body = JSON.parse(options.body || "{}");
      const keys = Object.keys(body).sort().join(",");
      if (path !== "/auth/face-results" || options.method !== "POST" || options.cache !== "no-store" ||
          !viewer || options.headers["X-Moony-Session"] !== viewer ||
          keys !== "completionId,displayName,resultType,testId" || body.testId !== testId ||
          !["reject","freepass"].includes(body.resultType) || !labels.ko.includes(body.displayName) ||
          !/^[a-f0-9-]{36}$/.test(body.completionId)) {
        violations.push("unapproved request");
        throw Error("unexpected payload");
      }
      requests.push(body);
      const id = body.completionId;
      if (receipts.has(id) && rows.get(viewer)?.completionId !== id) return response({ status: "stale" });
      receipts.add(id);
      rows.set(viewer, body);
      if (client.drop) throw Error("lost response");
      return response(saved);
    } };
    return client;
  }

  function trace(t, c) {
    assert.deepEqual(c.violations, []);
    t.diagnostic(JSON.stringify({ clientSha256: hash, resultPosts: c.requests.length,
      uniqueCompletions: c.receipts.size, finalRows: c.rows.size,
      allowedKeys: Object.keys(c.requests[0] || {}).sort(), unapprovedRequests: c.violations.length }));
  }

  test("built client: block a different account on first automatic save", async t => {
    const client = sandbox("member-b");
    const p = await page({ client, auth: {
      subscribe(fn) {
        fn({ user: { id: "member-a" } });
        return () => {};
      },
    } });
    await p.analyze();
    assert.equal(p.calls.predictions, 1);
    assert.equal(client.requests.length, 0);
    assert.equal(p.node("result-title").textContent, "");
    assert.equal(p.node("face-image").src, undefined);
    assert.equal(p.action.hidden, true);
    trace(t, client);
  });

  for (const mode of ["cancel", "success"]) {
    test("built client: explicit guest login " + mode, async t => {
      const client = sandbox(null);
      const first = await page({ client });
      await first.analyze();
      assert.equal(first.storage.size, 0);
      assert.equal(client.requests.length, 0);
      first.action.click();
      first.action.click();
      await tick();
      assert.equal(first.calls.navigation.length, 1);
      assert.match(first.calls.navigation[0], /^\/login\/\?v=face161#[-a-f0-9]{36}$/);
      const key = "moony.face.v1." + testId;
      const entry = JSON.parse(first.storage.get(key));
      assert.deepEqual(Object.keys(entry.result).sort(), ["completionId","displayName","resultType","testId"]);
      assert.doesNotMatch(JSON.stringify([...first.storage]), /data:image|synthetic.png|probability|percent/);
      assert.equal(client.requests.length, 0);
      // The home runner covers the provider and validates the proof. Simulate its successful return here.
      if (mode === "success") {
        client.member = "member-a";
        entry.attempt = "a".repeat(43);
        first.storage.set(key, JSON.stringify(entry));
      }
      const back = await page({ client, storage: first.storage });
      await waitUntil(() => back.message.textContent);
      assert.equal(client.requests.length, Number(mode === "success"));
      assert.equal(client.rows.size, Number(mode === "success"));
      if (mode === "success") assert.deepEqual(client.rows.get("member-a"), entry.result);
      assert.equal(back.node("result-title").textContent, result.displayName);
      assert.deepEqual(back.calls.navigation, mode === "success" ? [profile] : []);
      assert.equal(first.storage.has(key), false);
      trace(t, client);
    });
  }

  test("built client: latest, duplicate, lost response, deletion and late retry", async t => {
    const client = sandbox("member-a");
    const p = await page({ client });
    await p.analyze("freepass");
    await waitUntil(() => p.message.textContent.includes("저장했어요"));
    assert.equal(client.rows.get("member-a").resultType, "freepass");
    client.drop = true;
    await p.analyze("reject");
    await waitUntil(() => !p.action.hidden);
    assert.equal(client.rows.size, 1);
    assert.equal(client.rows.get("member-a").resultType, "reject");
    assert.equal(client.receipts.size, 2);
    client.rows.delete("member-a");
    client.drop = false;
    p.action.click();
    p.action.click();
    await waitUntil(() => p.message.textContent.includes("더 최근 결과"));
    assert.equal(client.requests.length, 3);
    assert.deepEqual(client.requests[2], client.requests[1]);
    assert.equal(client.receipts.size, 2);
    assert.equal(client.rows.size, 0);
    assert.equal(p.action.hidden, true);
    checkProfileLink(p);
    trace(t, client);
  });

  test("built client: new account cannot recover another member's failed save", async t => {
    const client = sandbox("member-a");
    client.drop = true;
    const first = await page({ client });
    await first.analyze();
    await waitUntil(() => !first.action.hidden);
    assert.equal(client.requests.length, 1);
    assert.equal(first.storage.size, 1);
    client.member = "member-b";
    client.drop = false;
    const second = await page({ client, storage: first.storage });
    await waitUntil(() => !first.storage.size);
    assert.equal(client.requests.length, 1);
    assert.equal(client.rows.has("member-b"), false);
    assert.equal(second.node("result-title").textContent, "");
    assert.equal(second.action.hidden, true);
    checkProfileLink(second);
    trace(t, client);
  });
}
