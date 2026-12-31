// The shared client owns session checks, login handoff and retry persistence.
// Keep only the active completion and UI state in this document.
document.addEventListener("DOMContentLoaded", () => {
  const action = document.getElementById("result-save-action");
  if (!action) return;
  const status = document.getElementById("result-save-status");
  const area = document.getElementById("result-area");
  const testId = "sanggyeonrye-test";
  const profileUrl = "/auth/profile#test-results";
  const api = window.MoonyFaceResults;
  const messages = {
    ko: {
      saving: "결과를 저장하고 있어요.",
      saved: "내 정보에 최신 결과를 저장했어요.",
      viewProfile: "내 정보에서 보기",
      guest: "로그인하면 내 정보에 결과 유형과 테스트 날짜를 저장해요. 사진은 저장하지 않아요.",
      login: "로그인하고 결과 저장",
      cancelled: "로그인을 취소했어요. 결과는 저장되지 않았어요.",
      loginFailed: "로그인 화면을 열지 못했어요. 다시 시도해 주세요.",
      failed: "결과를 저장하지 못했어요. 다시 분석할 필요 없이 저장할 수 있어요.",
      retry: "다시 저장하기",
      unverified: "계정을 확인하지 못해 결과를 불러오지 못했어요.",
      resume: "다시 확인하기",
      stale: "내 정보에 더 최근 결과가 있거나 이 결과가 삭제됐어요.",
      invalid: "이 결과를 저장할 수 없어요.",
    },
    en: {
      saving: "Saving your result…",
      saved: "Your latest result is saved in My profile.",
      viewProfile: "View in My profile",
      guest: "Sign in to save the result type and test date to your profile. Your photo is never saved.",
      login: "Sign in and save result",
      cancelled: "Sign-in cancelled. Your result was not saved.",
      loginFailed: "Couldn’t open sign-in. Please try again.",
      failed: "Couldn’t save the result. Try saving again without retaking the test.",
      retry: "Try saving again",
      unverified: "We couldn’t verify your account to restore the result.",
      resume: "Check again",
      stale: "This result was replaced or deleted.",
      invalid: "This result can’t be saved.",
    },
    ja: {
      saving: "結果を保存しています。",
      saved: "最新の結果をマイページに保存しました。",
      viewProfile: "マイページで見る",
      guest: "ログインすると結果のタイプとテスト日を保存できます。写真は保存しません。",
      login: "ログインして結果を保存",
      cancelled: "ログインをキャンセルしました。結果は保存されていません。",
      loginFailed: "ログイン画面を開けませんでした。もう一度お試しください。",
      failed: "結果を保存できませんでした。再分析せずに保存をやり直せます。",
      retry: "もう一度保存",
      unverified: "アカウントを確認できないため、結果を復元できませんでした。",
      resume: "もう一度確認",
      stale: "この結果は更新または削除されました。",
      invalid: "この結果は保存できません。",
    },
    zh: {
      saving: "正在保存结果。",
      saved: "最新结果已保存到个人资料。",
      viewProfile: "在个人资料中查看",
      guest: "登录后可将结果类型和测试日期保存到个人资料。照片不会被保存。",
      login: "登录并保存结果",
      cancelled: "已取消登录，结果未保存。",
      loginFailed: "无法打开登录页面，请重试。",
      failed: "未能保存结果。无需重新分析，可直接重试。",
      retry: "重新保存",
      unverified: "无法验证账户，暂时无法恢复结果。",
      resume: "重新验证",
      stale: "此结果已被替换或删除。",
      invalid: "无法保存此结果。",
    },
    vi: {
      saving: "Đang lưu kết quả…",
      saved: "Đã lưu kết quả mới nhất vào hồ sơ.",
      viewProfile: "Xem trong hồ sơ",
      guest: "Đăng nhập để lưu loại kết quả và ngày làm bài vào hồ sơ. Ảnh của bạn sẽ không được lưu.",
      login: "Đăng nhập và lưu kết quả",
      cancelled: "Đã hủy đăng nhập. Kết quả chưa được lưu.",
      loginFailed: "Không mở được trang đăng nhập. Vui lòng thử lại.",
      failed: "Không lưu được kết quả. Bạn có thể lưu lại mà không cần phân tích lại.",
      retry: "Thử lưu lại",
      unverified: "Không thể xác minh tài khoản để khôi phục kết quả.",
      resume: "Kiểm tra lại",
      stale: "Kết quả này đã được thay thế hoặc xóa.",
      invalid: "Không thể lưu kết quả này.",
    },
    id: {
      saving: "Menyimpan hasil…",
      saved: "Hasil terbaru disimpan di profil Anda.",
      viewProfile: "Lihat di profil saya",
      guest: "Masuk untuk menyimpan jenis hasil dan tanggal tes di profil Anda. Foto Anda tidak disimpan.",
      login: "Masuk dan simpan hasil",
      cancelled: "Proses masuk dibatalkan. Hasil belum disimpan.",
      loginFailed: "Halaman masuk tidak dapat dibuka. Silakan coba lagi.",
      failed: "Gagal menyimpan hasil. Coba simpan lagi tanpa mengulang tes.",
      retry: "Coba simpan lagi",
      unverified: "Akun Anda belum dapat diverifikasi untuk memulihkan hasil.",
      resume: "Periksa lagi",
      stale: "Hasil ini sudah diganti atau dihapus.",
      invalid: "Hasil ini tidak dapat disimpan.",
    },
  };
  const text = messages[getNormalizedLang()];
  const actions = document.querySelector(".result-actions");
  const profileLink = document.createElement("a");
  profileLink.className = "result-profile-link";
  profileLink.href = profileUrl;
  profileLink.textContent = text.viewProfile;
  let current = null;
  let next = null;
  let generation = 0;
  let redirected = false;
  let away = false;
  let analyzing = false;

  function show(message, command = null) {
    next = command;
    status.textContent = text[message] || "";
    if (message === "saved") actions.prepend(profileLink);
    else profileLink.remove();
    action.hidden = action.disabled = !command;
    action.textContent = command === "save" ? text.retry : text[command] || "";
  }

  function begin() {
    ++generation;
    analyzing = false;
    current = null;
    area.removeAttribute("data-recovering");
    show(null);
  }

  function clear() {
    begin();
    clearSgtResult();
  }

  function display(outcome, command) {
    switch (outcome) {
      case "changed": return clear();
      case "saved":
        show("saved");
        if (current.origin === "login" && !redirected) {
          redirected = true;
          location.replace(profileUrl);
        }
        return;
      case "cancelled":
      case "guest": return show(outcome, "login");
      case "failed": return command === "login" ? show("loginFailed", "login") : show("failed", "save");
      case "stale": return show("stale");
      default: return show("invalid");
    }
  }

  async function request(command) {
    const turn = ++generation;
    const focused = document.activeElement === action;
    show(command === "save" ? "saving" : null);
    let reply;
    try {
      reply = await api[command](current.result);
    } catch {
      reply = { status: "failed" };
    }
    if (turn !== generation || away || redirected) return;
    // Successful login launch navigates away. Only resume confirms a write.
    if (command === "login" && !reply) return;
    display(reply?.status, command);
    if (focused && current) (next ? action : status).focus();
  }

  function complete() {
    analyzing = false;
    if (!currentResultTitle || current || away || redirected || area.style.display === "none") return;
    try {
      // The existing comment/header return hint stays local. Never forward its scores or gender.
      const result = {
        testId, resultType: currentAgency, displayName: currentResultTitle,
        completionId: api.createCompletionId(),
      };
      current = { result, origin: "auto" };
      request("save");
    } catch {
      // The free result and retry stay usable if the shared script is unavailable.
      show("invalid");
    }
  }

  async function resume() {
    const turn = ++generation;
    const retry = area.hasAttribute("data-recovering");
    if (retry) {
      next = null;
      action.disabled = true;
    }
    let handoff;
    try {
      handoff = await api.resume(testId);
    } catch {
      handoff = { status: "failed" };
    }
    if (turn !== generation || away || redirected) return;
    if (!handoff) {
      if (retry) clear();
      return;
    }
    if (handoff.status === "changed") return clear();
    const { result, origin } = handoff;
    // A session lookup failed before the shared client could verify ownership.
    // Do not infer a guest, reuse a cached title or submit anything from here.
    if (!result && handoff.status === "failed") {
      clear();
      area.setAttribute("data-recovering", "");
      area.style.display = "block";
      document.querySelector(".file-upload-content").style.display = "block";
      show("unverified", "resume");
      action.focus();
      return;
    }
    if (retry) clear();
    if (result?.testId !== testId || !result.completionId || !["auto", "login"].includes(origin)) return;
    if (!restoreSgtSummary(result)) return;
    current = { result, origin };
    display(handoff.status, "save");
    if (current && !redirected) (next ? action : status).focus();
  }

  function discard() {
    const id = current?.result.completionId;
    begin();
    if (id) api.discard(testId, id);
  }

  window.SgtResultSave = {
    begin() {
      discard();
      analyzing = true;
    },
    complete, discard,
  };
  action.addEventListener("click", () => {
    if (!next || away || redirected) return;
    if (next === "resume") resume();
    else if (current) request(next);
  });
  // An upload may span a session change before the first result exists.
  // After completion the shared client owns session-bound retries and clearing.
  let viewer;
  window.MoonyAuth?.subscribe?.(session => {
    const id = session?.user?.id ?? null;
    if (analyzing && viewer !== undefined && viewer !== id) clear();
    viewer = id;
  });
  api?.onClear(clear);
  window.addEventListener("pagehide", event => {
    away = true;
    // A BFCache snapshot can paint before the first session request finishes.
    // Keep the shared handoff intact, but never cache an old viewer's result UI.
    if (event.persisted) clear();
    else ++generation;
  });
  window.addEventListener("pageshow", event => {
    if (!event.persisted || !away || redirected) return;
    away = false;
    if (api) resume();
  });
  if (api) resume();
});
