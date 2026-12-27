// 대댓글 관련 전역 변수
let replyingToId = null; // 현재 답글 대상 댓글 ID
let replyTrigger = null;

// 다국어 메시지 사전
const MESSAGES = {
  ko: {
    login: "댓글과 답글을 쓰려면 로그인하세요. 모든 글은 로그인 없이 읽을 수 있습니다.",
    delete_confirm: "이 댓글을 삭제할까요?",
    expired: "결과 보관 시간이 지났습니다. 이 페이지에서 무료로 다시 테스트하세요.",
    offline: "지금은 로그인을 확인할 수 없습니다.",
    comment_empty: "내용을 입력해주세요.",
    nickname_empty: "내 정보에서 닉네임을 설정한 뒤 댓글과 답글을 작성할 수 있습니다.",
    content_empty: "댓글 내용을 입력해주세요.",
    comment_too_long: "댓글은 500자 이내로 작성해주세요.",
    edit_prompt: "수정할 내용을 입력해주세요:",
    delete_success: "댓글이 삭제되었습니다.",
    deleted_comment: "삭제된 댓글입니다.",
    update_success: "댓글이 수정되었습니다.",
    post_success: "댓글이 등록되었습니다!",
    fail: "오류가 발생했습니다.",
    reply: "답글",
    reply_to: "{nickname}님에게 답글",
    cancel_reply: "취소",
    more_options: "댓글 옵션 더보기",
    edit: "수정",
    delete: "삭제",
    previous_page: "이전 페이지",
    next_page: "다음 페이지",
    empty_list: "아직 댓글이 없습니다. 가장 먼저 분석 결과를 공유해 보세요!",
    comments_read_error: "댓글을 불러오지 못했습니다.",
    retry_read: "다시 시도",
  },
  en: {
    login: "Sign in to comment or reply. Everyone can read the discussion.",
    delete_confirm: "Delete this comment?",
    expired: "Your result has expired. Take the test again for free on this page.",
    offline: "Sign-in is currently unavailable.",
    comment_empty: "Please enter content.",
    nickname_empty: "Set a nickname in My Profile to post comments and replies.",
    content_empty: "Please enter comment content.",
    comment_too_long: "Comment must be within 500 characters.",
    edit_prompt: "Enter new content:",
    delete_success: "Comment deleted.",
    deleted_comment: "This comment was deleted.",
    update_success: "Comment updated.",
    post_success: "Comment posted!",
    fail: "An error occurred.",
    reply: "Reply",
    reply_to: "Reply to {nickname}",
    cancel_reply: "Cancel",
    more_options: "More comment options",
    edit: "Edit",
    delete: "Delete",
    previous_page: "Previous page",
    next_page: "Next page",
    empty_list: "No comments yet. Be the first to share your analysis result!",
    comments_read_error: "Could not load comments.",
    retry_read: "Retry",
  },
  ja: {
    login: "コメントや返信にはログインが必要です。閲覧はどなたでもできます。",
    delete_confirm: "このコメントを削除しますか？",
    expired: "結果の保存期限が切れました。このページで無料でもう一度お試しください。",
    offline: "現在ログインを確認できません。",
    comment_empty: "内容を入力してください。",
    nickname_empty: "コメントや返信を投稿するには、マイページでニックネームを設定してください。",
    content_empty: "コメント内容を入力してください。",
    comment_too_long: "コメントは500文字以内で入力してください。",
    edit_prompt: "修正する内容を入力してください：",
    delete_success: "コメントが削除されました。",
    deleted_comment: "削除されたコメントです。",
    update_success: "コメントが修正されました。",
    post_success: "コメントが登録されました！",
    fail: "エラーが発生しました。",
    reply: "返信",
    reply_to: "{nickname}さんへの返信",
    cancel_reply: "キャンセル",
    more_options: "コメントのその他の操作",
    edit: "編集",
    delete: "削除",
    previous_page: "前のページ",
    next_page: "次のページ",
    empty_list: "まだコメントがありません。最初に分析結果を共有しましょう！",
    comments_read_error: "コメントを読み込めませんでした。",
    retry_read: "再試行",
  },
  zh: {
    login: "登录后即可评论或回复。所有人都可以阅读。",
    delete_confirm: "确定删除这条评论吗？",
    expired: "结果已过期。请在本页免费重新测试。",
    offline: "暂时无法确认登录状态。",
    comment_empty: "请输入内容。",
    nickname_empty: "请先在个人资料中设置昵称，再发表评论或回复。",
    content_empty: "请输入评论内容。",
    comment_too_long: "评论请控制在500字以内。",
    edit_prompt: "请输入修改内容：",
    delete_success: "评论已删除。",
    deleted_comment: "此评论已删除。",
    update_success: "评论已修改。",
    post_success: "评论已发布！",
    fail: "发生错误。",
    reply: "回复",
    reply_to: "回复 {nickname}",
    cancel_reply: "取消",
    more_options: "更多评论选项",
    edit: "编辑",
    delete: "删除",
    previous_page: "上一页",
    next_page: "下一页",
    empty_list: "暂无评论。快来分享你的分析结果吧！",
    comments_read_error: "无法加载评论。",
    retry_read: "重试",
  },
  id: {
    login: "Masuk untuk berkomentar atau membalas. Semua orang dapat membaca.",
    delete_confirm: "Hapus komentar ini?",
    expired: "Hasil Anda telah kedaluwarsa. Ulangi tes gratis di halaman ini.",
    offline: "Status masuk belum dapat diverifikasi.",
    comment_empty: "Masukkan konten.",
    nickname_empty: "Atur nama panggilan di Profil Saya untuk berkomentar atau membalas.",
    content_empty: "Masukkan komentar.",
    comment_too_long: "Maks 500 karakter.",
    edit_prompt: "Konten baru:",
    delete_success: "Dihapus.",
    deleted_comment: "Komentar ini telah dihapus.",
    update_success: "Diperbarui.",
    post_success: "Terposting!",
    fail: "Kesalahan.",
    reply: "Balas",
    reply_to: "Balas ke {nickname}",
    cancel_reply: "Batal",
    more_options: "Opsi komentar lainnya",
    edit: "Edit",
    delete: "Hapus",
    previous_page: "Halaman sebelumnya",
    next_page: "Halaman berikutnya",
    empty_list: "Belum ada komentar. Jadilah yang pertama membagikan hasil analisis Anda!",
    comments_read_error: "Komentar tidak dapat dimuat.",
    retry_read: "Coba lagi",
  },
  vi: {
    login: "Đăng nhập để bình luận hoặc trả lời. Mọi người đều có thể đọc.",
    delete_confirm: "Xóa bình luận này?",
    expired: "Kết quả đã hết hạn. Hãy làm lại bài kiểm tra miễn phí trên trang này.",
    offline: "Hiện không thể xác minh đăng nhập.",
    comment_empty: "Nhập nội dung.",
    nickname_empty: "Hãy đặt biệt danh trong Hồ sơ của tôi để bình luận hoặc trả lời.",
    content_empty: "Nhập bình luận.",
    comment_too_long: "Tối đa 500 ký tự.",
    edit_prompt: "Nội dung mới:",
    delete_success: "Đã xóa.",
    deleted_comment: "Bình luận này đã bị xóa.",
    update_success: "Đã cập nhật.",
    post_success: "Đã đăng!",
    fail: "Lỗi.",
    reply: "Trả lời",
    reply_to: "Trả lời {nickname}",
    cancel_reply: "Hủy",
    more_options: "Thêm tùy chọn bình luận",
    edit: "Chỉnh sửa",
    delete: "Xóa",
    previous_page: "Trang trước",
    next_page: "Trang sau",
    empty_list: "Chưa có bình luận nào. Hãy là người đầu tiên chia sẻ kết quả của bạn!",
    comments_read_error: "Không tải được bình luận.",
    retry_read: "Thử lại",
  },
};

// 현재 언어 감지 및 메시지 반환 함수
function t(key, params = {}) {
  let lang = document.documentElement.lang || "en";
  if (!MESSAGES[lang]) lang = "en";
  let msg = MESSAGES[lang][key] || MESSAGES["en"][key];
  Object.keys(params).forEach((param) => {
    msg = msg.replace(`{${param}}`, params[param]);
  });
  return msg;
}

const APP = "sanggyeonrye-test";
const ITEMS_PER_PAGE = 10;
const RETURN_KEY = "sgt.login.return.v1";
const RETURN_TTL = 10 * 60 * 1000;
let currentCommentPage = 1;
let memberId = null;
let memberNickname = "";
let nicknameVersion = 0;
let draftOwner = null;
let sessionVersion = 0;
let commentRequest = 0;
let writing = false;
let commentIntent = null;
let returnHint = null;
let replyLayout = null;
let lastPage = null;
let pendingCommentFocus = null;
let suspended = false;
let subscribed = false;

function showStatus(key) {
  const status = document.getElementById("comment-status");
  status.hidden = !key;
  status.textContent = key ? t(key) : "";
}

function positionHint(row) {
  const target = row || Array.from(document.querySelectorAll(".comment-item")).find(
    (item) =>
      item.getBoundingClientRect().bottom > 0 && item.getBoundingClientRect().top < window.innerHeight,
  );
  return {
    anchor: (target && Number(target.id.slice(8))) || null,
    offset: target?.getBoundingClientRect().top,
    y: window.scrollY,
    page: currentCommentPage,
  };
}

function saveReturn(event) {
  const lang = document.documentElement.lang;
  if (event?.detail && (event.detail.app !== APP || event.detail.lang !== lang)) return;
  const intent = commentIntent;
  commentIntent = null;
  try {
    window.sessionStorage.removeItem(RETURN_KEY);
    window.sessionStorage.setItem(
      RETURN_KEY,
      JSON.stringify({
        ...(intent && Date.now() - intent.saved < RETURN_TTL ? intent : positionHint()),
        app: APP,
        lang,
        saved: Date.now(),
        result: window.snapshotSgtResult?.(),
      }),
    );
  } catch {
    // Private browsing may disable storage. Do not put return data into a URL.
  }
}

function consumeReturn() {
  try {
    const raw = window.sessionStorage.getItem(RETURN_KEY);
    window.sessionStorage.removeItem(RETURN_KEY);
    if (!raw) return;
    const hint = JSON.parse(raw);
    if (
      hint?.lang !== document.documentElement.lang ||
      !Number.isSafeInteger(hint.saved) ||
      hint.saved > Date.now() ||
      !Number.isSafeInteger(hint.page) ||
      hint.page < 1
    )
      return;
    if (Date.now() - hint.saved >= RETURN_TTL) {
      if (hint.result) {
        const upload = document.querySelector(".file-upload");
        if (upload) {
          const notice = document.createElement("p");
          notice.setAttribute("role", "status");
          notice.textContent = t("expired");
          upload.before(notice);
        } else showStatus("expired");
      }
      return;
    }
    const { anchor, offset, y, saved, kind } = hint;
    // Only the shared client may confirm the return. Never read a confirmation from storage.
    if (!kind || (hint.app === APP && kind === "reply" &&
        Number.isSafeInteger(anchor) && anchor > 0 && anchor <= 2147483647 && Number.isFinite(offset))) {
      returnHint = { anchor, offset, y, saved, kind };
    }
    currentCommentPage = hint.page;
    if (hint.result) window.restoreSgtResult?.(hint.result);
  } catch {
    // Storage may be unavailable or contain obsolete data. Free testing remains available.
  }
}

async function confirmReplyReturn() {
  try {
    const result = await window.MoonyAuth.consumeLoginReturn?.();
    return result?.loginCompleted === true;
  } catch {
    return false;
  }
}

async function restorePosition(hint, request) {
  const current = () => request === commentRequest && hint === returnHint && !suspended;
  if (!current()) return;
  const anchor = Number.isSafeInteger(hint.anchor) && document.getElementById("comment-" + hint.anchor);
  if (hint.kind) {
    const ready = () => current() && document.visibilityState === "visible" && document.hasFocus();
    if (!ready()) return;
    const parent = lastPage.comments.find((row) => row.id === hint.anchor && row.parent_id == null);
    const trigger = anchor?.querySelector(".btn-reply");
    if (!parent || parent.deleted_at || !trigger || document.activeElement !== document.body) {
      returnHint = null;
      return;
    }

    // A refresh can replace the list while this tab's single-use check is pending.
    const canReply = () => hint.kind === "reply" && !!memberId && !!memberNickname &&
      Date.now() - hint.saved < RETURN_TTL && hint.saved <= Date.now();
    let confirmed = false;
    if (canReply()) {
      hint.confirmation ??= confirmReplyReturn();
      confirmed = await hint.confirmation;
      if (!ready()) return;
    }
    returnHint = null;
    if (document.activeElement !== document.body || !trigger.isConnected) return;
    const replying = confirmed && canReply();
    if (replying) showReply(parent.id, trigger);
    focusThread(anchor, hint.offset, replying);
    return;
  }
  returnHint = null;
  if (anchor && Number.isFinite(hint.offset)) {
    window.scrollBy({ top: anchor.getBoundingClientRect().top - hint.offset, behavior: "instant" });
  } else if (Number.isFinite(hint.y)) {
    window.scrollTo({ top: hint.y, behavior: "instant" });
  }
}

function focusThread(anchor, offset, replying) {
  const target = replying ? document.getElementById("cmt-content") : anchor;
  if (!replying) anchor.tabIndex = -1;
  positionThread(anchor, offset, target);
  target.focus({ preventScroll: true });
  if (replying && document.activeElement === target) watchReplyLayout(anchor, offset, target);
}

function positionThread(anchor, offset, target, onlyIfClipped = false) {
  const row = anchor.getBoundingClientRect();
  const field = target.getBoundingClientRect();
  const viewport = window.visualViewport;
  const height = viewport?.height ?? window.innerHeight;
  const viewTop = viewport?.offsetTop ?? 0;
  const viewBottom = viewTop + height;
  if (height <= 0) return false;
  const label = target === anchor ? row : document.getElementById("reply-indicator").getBoundingClientRect();
  // Prioritize the editor and its focus outline, then the label, then the row.
  const outline = 5;
  const start = field.bottom - label.top + outline <= height ? label.top : field.top;
  const end = row.bottom - start <= height ? row.bottom : field.bottom;
  if (onlyIfClipped && start >= viewTop && end <= viewBottom &&
      field.top >= viewTop + outline && field.bottom <= viewBottom - outline) return false;
  const space = Math.max(0, height - (end - start));
  const margin = Math.min(8, space / 2);
  const below = start === field.top ? margin : Math.min(space, Math.max(outline, margin));
  const top = viewTop + Math.min(margin, space - below);
  const bottom = viewBottom - below;
  const delta = Math.min(start - top, Math.max(row.top - offset, end - bottom));
  if (Math.abs(delta) < 1) return false;
  window.scrollBy({ top: delta, behavior: "instant" });
  return true;
}

// A login return can settle across a viewport change. Recheck only this focused
// editor, never refocus it or replay the login/parent selection.
function watchReplyLayout(anchor, offset, target) {
  const layout = { anchor, offset, target, repairs: 0 };
  replyLayout = layout;
  rememberReplyViewport(layout);
  layout.timer = setTimeout(stopReplyLayout, 2000);
  window.visualViewport?.addEventListener("resize", scheduleReplyLayout);
  if (window.ResizeObserver) {
    layout.observer = new window.ResizeObserver(scheduleReplyLayout);
    layout.observer.observe(document.documentElement);
    layout.observer.observe(document.getElementById("reply-indicator"));
  }
  scheduleReplyLayout();
}

function rememberReplyViewport(layout) {
  layout.y = window.scrollY;
  layout.width = window.innerWidth;
  layout.height = window.innerHeight;
  layout.visibleHeight = window.visualViewport?.height;
}

function stopReplyLayout() {
  if (!replyLayout) return;
  clearTimeout(replyLayout.timer);
  replyLayout.observer?.disconnect();
  window.visualViewport?.removeEventListener("resize", scheduleReplyLayout);
  replyLayout = null;
}

function scheduleReplyLayout() {
  const layout = replyLayout;
  if (!layout || layout.queued) return;
  layout.queued = true;
  requestAnimationFrame(() => {
    if (replyLayout !== layout) return;
    layout.queued = false;
    const { anchor, offset, target } = layout;
    if (suspended || !document.hasFocus() || document.visibilityState !== "visible" ||
        target !== document.activeElement || !anchor.isConnected || anchor.id !== "comment-" + replyingToId)
      return stopReplyLayout();
    if (positionThread(anchor, offset, target, true) && ++layout.repairs >= 2) return stopReplyLayout();
    rememberReplyViewport(layout);
  });
}

function updateLoginUi() {
  const header = document.querySelector("moony-studio-header");
  const shared =
    header?.hasAttribute("data-moony-auth") ||
    header?.querySelector("[data-moony-auth]") ||
    header?.shadowRoot?.querySelector("[data-moony-auth]");
  const canLogin = typeof window.MoonyAuth?.login === "function";
  const canCompose = !!memberId && !!memberNickname;
  document.getElementById("comment-login").hidden = canCompose;
  document.getElementById("comment-login-message").textContent = canCompose
    ? "" : t(memberId ? "nickname_empty" : canLogin ? "login" : "offline");
  document.getElementById("comment-providers").hidden = !!memberId || !!shared || !canLogin;
  document.getElementById("cmt-nickname").value = memberNickname;
  document.querySelector(".comment-form-container").hidden = !canCompose;
}

function clearDraft() {
  document.getElementById("cmt-content").value = "";
  cancelReply(false);
  draftOwner = null;
}

function userId(session) {
  const id = session?.user?.id;
  return subscribed && typeof id === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)
    ? id
    : null;
}

// Only the current session supplies the display name. Match the create RPC's
// btrim and char_length limits without counting a surrogate pair twice.
function profileNickname(session) {
  const value = session?.nickname;
  if (typeof value !== "string" || /[\r\n\0]/.test(value)) return "";
  const name = value.replace(/^ +| +$/g, "");
  return /\S/u.test(name) && [...name].length <= 20 ? name : "";
}

function updateProfile(session) {
  const name = memberId ? profileNickname(session) : "";
  if (memberId && !name && returnHint?.kind === "reply") returnHint.kind = "read";
  if (name !== memberNickname) nicknameVersion++;
  memberNickname = name;
  updateLoginUi();
}

// Invalidate before any await. Never let a previous list or mutation repaint the next account.
function lockSession() {
  stopReplyLayout();
  // Capture before hiding controls changes the height of the thread. The server locates
  // the current page by id, even when other members have posted in the meantime.
  if (!returnHint) {
    const visible = positionHint();
    if (visible.anchor) returnHint = visible;
  }
  sessionVersion++;
  commentRequest++;
  memberId = null;
  writing = false;
  updateProfile(null);
  if (lastPage) {
    const publicRow = (row) => ({ ...row, mine: false });
    lastPage = {
      ...lastPage,
      comments: lastPage.comments.map(publicRow),
      replies: lastPage.replies.map(publicRow),
    };
    renderComments(lastPage.comments, lastPage.replies);
  }
}

// This guard exists only in memory and can only downgrade a pending reply to reading.
function observeReturnMember(id) {
  if (returnHint?.kind !== "reply") return;
  if (!id || (returnHint.viewer && returnHint.viewer !== id)) returnHint.kind = "read";
  else returnHint.viewer = id;
}

function applySession(session) {
  const id = userId(session);
  observeReturnMember(id);
  if (id !== draftOwner) commentIntent = null;
  if (!id || draftOwner !== id) clearDraft();
  memberId = draftOwner = id;
  updateProfile(session);
  return fetchComments(currentCommentPage);
}

async function refreshSession() {
  lockSession();
  const version = sessionVersion;
  let session = null;
  try {
    session = await window.MoonyAuth.session();
  } catch {
    // Keep guest access, including list and retry, on session errors.
  }
  if (version !== sessionVersion || suspended) return;
  return applySession(session);
}

function sessionChanged(session) {
  // subscribe() may synchronously replay a cached value before registration completes.
  observeReturnMember(session?.user?.id);
  if (!subscribed) return;
  const id = userId(session);
  if (suspended) {
    if (!id || draftOwner !== id) {
      commentIntent = null;
      clearDraft();
    }
    return;
  }
  // A profile edit or provider link must not discard the draft, its parent or focus.
  if (id && memberId === id) return updateProfile(session);
  lockSession();
  return applySession(session);
}

async function fetchComments(page = 1, pageButton = null) {
  const list = document.getElementById("comment-list");
  if (!list || suspended) return;
  const request = ++commentRequest;
  const args = { page };
  if (pageButton) {
    returnHint = null;
    commentIntent = null;
  }
  if (Number.isSafeInteger(returnHint?.anchor)) args.anchor = returnHint.anchor;
  let result;
  try {
    result = await window.MoonyAuth.comment(APP, "list", args);
    if (
      !Array.isArray(result?.comments) ||
      !Array.isArray(result.replies) ||
      !Number.isSafeInteger(result.count) ||
      result.count < 0 ||
      !Number.isSafeInteger(result.page) ||
      result.page < 1 ||
      [...result.comments, ...result.replies].some((c) => !Number.isSafeInteger(c?.id))
    ) {
      throw new Error("Invalid comments");
    }
  } catch {
    if (request === commentRequest) showCommentReadError(page, "comments_read_error", pageButton);
    return;
  }
  if (request !== commentRequest) return;

  const active = document.activeElement;
  const fromRetry = active === document.getElementById("comment-read-retry");
  const focusedPagination = active.closest("#pagination-container");
  lastPage = result;
  renderCommentPage(result.comments, result.replies, result.count, result.page);
  document.getElementById("comment-read-error").hidden = true;
  document.getElementById("comment-read-message").textContent = "";
  if (fromRetry || (focusedPagination && (!active.isConnected || active.disabled))) {
    const currentButton = document.querySelector('#pagination-container [aria-current="page"]');
    (pageButton && currentButton ? currentButton : list).focus({ preventScroll: true });
  }
  if (returnHint) {
    const hint = returnHint;
    requestAnimationFrame(() => restorePosition(hint, request));
  }
}

function renderCommentPage(comments, replies, count, page) {
  document.getElementById("comment-count").textContent = count;
  renderComments(comments, replies);
  renderPagination(count, page);
  currentCommentPage = page;
}

function showCommentReadError(page, message, pageButton) {
  const error = document.getElementById("comment-read-error");
  const retry = document.getElementById("comment-read-retry");
  const restoreFocus = document.activeElement === retry;
  const list = document.getElementById("comment-list");
  const pagination = document.getElementById("pagination-container");

  retry.textContent = t("retry_read");
  retry.onclick = () => fetchComments(page, pageButton);
  error.classList.toggle("pagination-read-error", Boolean(pageButton));
  if (pageButton) {
    if (error.parentElement !== pagination) pagination.append(error);
  } else {
    list.before(error);
  }
  error.hidden = false;
  document.getElementById("comment-read-message").textContent = t(message);
  if (pageButton) positionPaginationError(error, pageButton);
  if (restoreFocus) retry.focus({ preventScroll: true });
}

function positionPaginationError(error, pageButton) {
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const bottom = top + (viewport?.height ?? window.innerHeight);
  const pager = error.parentElement;
  const pagination = pager.getBoundingClientRect();
  const height = error.getBoundingClientRect().height;
  const above = pagination.top - top;
  const below = bottom - pagination.bottom;

  error.classList.toggle(
    "pagination-read-error-below",
    below >= height || (above < height && below > above),
  );

  const notice = error.getBoundingClientRect();
  // In a wrapped pager, other page numbers can already sit outside the viewport.
  const button =
    (pager.querySelector(".page-btn:focus") || pageButton)?.getBoundingClientRect() ?? notice;
  const start = Math.min(notice.top, button.top);
  const end = Math.max(notice.bottom, button.bottom);
  const offset = end > bottom ? Math.ceil(end - bottom) : Math.min(0, Math.floor(start - top));
  if (offset) window.scrollBy({ top: offset, behavior: "instant" });
}

window.addEventListener("resize", () => {
  scheduleReplyLayout();
  const error = document.querySelector(".pagination-read-error:not([hidden])");
  if (error) positionPaginationError(error);
});

/**
 * 페이징 UI 렌더링
 */
function renderPagination(totalCount, page) {
  const paginationEl = document.getElementById("pagination-container");
  const numbersEl = document.getElementById("page-numbers");
  if (!paginationEl || !numbersEl) return;

  const prevBtn = paginationEl.querySelector(".prev");
  const nextBtn = paginationEl.querySelector(".next");
  prevBtn.setAttribute("aria-label", t("previous_page"));
  nextBtn.setAttribute("aria-label", t("next_page"));

  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);

  // 페이지가 없거나 1페이지뿐이면 처리
  if (totalPages <= 1) {
    if (totalCount === 0) {
      paginationEl.style.display = "none";
      numbersEl.replaceChildren();
    } else {
      paginationEl.style.display = "flex";
      numbersEl.innerHTML = `<button type="button" class="page-btn active" aria-current="page">1</button>`;
      prevBtn.disabled = true;
      nextBtn.disabled = true;
    }
    return;
  }

  paginationEl.style.display = "flex";

  // Prev/Next 버튼 상태
  prevBtn.disabled = page === 1;
  nextBtn.disabled = page === totalPages;

  // 이벤트 리스너 재할당
  prevBtn.onclick = () => fetchComments(page - 1, prevBtn);
  nextBtn.onclick = () => fetchComments(page + 1, nextBtn);

  // 페이지 번호 생성 (최대 5개 표시 알고리즘)
  let startPage = Math.max(1, page - 2);
  let endPage = Math.min(totalPages, startPage + 4);

  // 끝쪽 페이지 보정
  if (endPage - startPage < 4) {
    startPage = Math.max(1, endPage - 4);
  }

  let html = "";

  // 첫 페이지로 가는 버튼
  if (startPage > 1) {
    html += `<button class="page-btn" onclick="fetchComments(1, this)">1</button>`;
    if (startPage > 2) html += `<span class="page-dots">...</span>`;
  }

  for (let i = startPage; i <= endPage; i++) {
    const current = i === page;
    html += `<button type="button" class="page-btn${current ? " active" : ""}"${current ? ' aria-current="page"' : ""} onclick="fetchComments(${i}, this)">${i}</button>`;
  }

  // 마지막 페이지로 가는 버튼
  if (endPage < totalPages) {
    if (endPage < totalPages - 1) html += `<span class="page-dots">...</span>`;
    html += `<button class="page-btn" onclick="fetchComments(${totalPages}, this)">${totalPages}</button>`;
  }

  numbersEl.innerHTML = html;
}

function cancelCommentReturn(event) {
  stopReplyLayout();
  // Replacing a row can internally restore its focus while we preserve the reading position.
  if (event?.type !== "focusin" || returnHint?.kind || !event.target.closest?.(".comment-item"))
    returnHint = null;
}

// Moving from the prompt to the shared header is part of the same login flow.
function onCommentNavigation(event) {
  cancelCommentReturn(event);
  if (commentIntent && event.target.id !== "comment-login-message" &&
      !event.target.closest?.("#comment-providers, moony-studio-header")) commentIntent = null;
}

document.addEventListener("pointerdown", onCommentNavigation, true);
document.addEventListener("input", stopReplyLayout, true);
document.addEventListener("wheel", cancelCommentReturn, { passive: true });
document.addEventListener("touchmove", cancelCommentReturn, { passive: true });
window.addEventListener("scroll", () => {
  if (returnHint?.kind) returnHint = null;
  // Acknowledge our own instant scroll and a resize-induced scroll in either event order.
  const layout = replyLayout;
  if (layout && window.scrollY !== layout.y && layout.width === window.innerWidth &&
      layout.height === window.innerHeight && layout.visibleHeight === window.visualViewport?.height)
    stopReplyLayout();
}, { passive: true });
document.addEventListener("focusin", (event) => {
  pendingCommentFocus = null;
  onCommentNavigation(event);
});

function renderComments(comments, replies) {
  const list = document.getElementById("comment-list");
  if (!list) return;

  // Both the immediate permission lock and the later list response replace the rows.
  const active = document.activeElement;
  const row = active?.closest(".comment-item");
  const focused = row && list.contains(row) && {
    id: row.id,
    menu: !!active.closest(".more-menu-container"),
    row: active === row,
  };
  list.innerHTML = commentRowsHtml(comments, replies);
  if (focused && !active.isConnected) pendingCommentFocus = focused;
  if (!pendingCommentFocus) return;

  const replacement = document.getElementById(pendingCommentFocus.id);
  if (document.activeElement !== document.body || !replacement || !list.contains(replacement)) {
    pendingCommentFocus = null;
    return;
  }
  if (suspended || document.visibilityState === "hidden" || !document.hasFocus()) return;

  const target =
    (pendingCommentFocus.menu && replacement.querySelector(".btn-more")) ||
    (!pendingCommentFocus.row && replacement.querySelector(".btn-reply")) ||
    replacement;
  pendingCommentFocus = null;
  if (target === replacement) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

function commentRowsHtml(comments, replies) {
  if (comments.length === 0) {
    return `
      <div class="empty-state">
        <span class="empty-icon" aria-hidden="true">💬</span>
        <p>${t("empty_list")}</p>
      </div>`;
  }

  // 대댓글을 parent_id별로 그룹화
  const repliesByParent = {};
  replies.forEach((reply) => {
    if (!repliesByParent[reply.root_id ?? reply.parent_id]) {
      repliesByParent[reply.root_id ?? reply.parent_id] = [];
    }
    repliesByParent[reply.root_id ?? reply.parent_id].push(reply);
  });

  return comments
    .map((comment) => {
      const commentReplies = repliesByParent[comment.id] || [];
      return renderSingleComment(comment, false) + renderReplies(commentReplies);
    })
    .join("");
}

/**
 * 단일 댓글 렌더링
 */
function renderSingleComment(comment, isReply = false) {
  if (comment.deleted_at) {
    const itemClass = isReply ? "comment-item comment-reply" : "comment-item";
    return `<div class="${itemClass}" id="comment-${comment.id}">
      <p class="cmt-text">${t("deleted_comment")}</p>
    </div>`;
  }

  const dateObj = new Date(comment.created_at);
  const dateStr = `${dateObj.getFullYear()}.${String(dateObj.getMonth() + 1).padStart(2, "0")}.${String(dateObj.getDate()).padStart(2, "0")}`;

  let faceBadge = "";
  if (comment.face_type && comment.face_type !== "unknown") {
    const faceType = comment.face_type;
    let className = "badge-unknown";
    if (["FREEPASS", "MOONJEON"].includes(faceType)) {
      className = `badge-${faceType.toLowerCase()}`;
    }
    faceBadge = `<span class="face-badge ${className}">${escapeHtml(faceType)}</span>`;
  }

  const replyBtn = !isReply
    ? `
        <button class="btn-reply" onclick="startReply(${comment.id}, this)">
            <i class="fa-solid fa-reply"></i> ${t("reply")}
        </button>`
    : "";

  const itemClass = isReply ? "comment-item comment-reply" : "comment-item";

  return `
    <div class="${itemClass}" id="comment-${comment.id}">
        <div class="cmt-top">
            <div class="cmt-info">
                <span class="cmt-user">${escapeHtml(comment.nickname)}</span>
                ${faceBadge}
            </div>
            <div class="cmt-right-group">
                <span class="cmt-date">${dateStr}</span>
                ${
                  memberId && comment.mine === true
                    ? `<div class="more-menu-container">
                    <button type="button" class="btn-more" onclick="toggleMenu(event)" aria-label="${t("more_options")}" aria-expanded="false" aria-controls="menu-${comment.id}">
                        <i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i>
                    </button>
                    <div id="menu-${comment.id}" class="more-dropdown">
                        <button onclick="handleEdit(${comment.id}, this.closest('.comment-item').querySelector('.cmt-text').textContent)">
                            <i class="fa-solid fa-pen" aria-hidden="true"></i> ${t("edit")}
                        </button>
                        <button onclick="handleDelete(${comment.id})">
                            <i class="fa-solid fa-trash" aria-hidden="true"></i> ${t("delete")}
                        </button>
                    </div>
                </div>`
                    : ""
                }
            </div>
        </div>
        <div class="cmt-body">
            <div class="cmt-text">${escapeHtml(comment.content)}</div>
            ${replyBtn}
        </div>
    </div>`;
}

/**
 * 대댓글 목록 렌더링
 */
function renderReplies(replies) {
  if (!replies || replies.length === 0) return "";
  return replies.map((reply) => renderSingleComment(reply, true)).join("");
}

/**
 * 답글 작성 시작
 */
function startReply(parentId, trigger) {
  cancelCommentReturn();
  if (memberId && !memberNickname) {
    document.getElementById("comment-login-message").focus();
    return;
  }
  if (!memberId) {
    commentIntent = {
      ...positionHint(trigger.closest(".comment-item")),
      anchor: parentId,
      kind: "reply",
      saved: Date.now(),
    };
    document.getElementById("comment-login-message").focus();
    return;
  }
  showReply(parentId, trigger);
  document.getElementById("cmt-content").focus();
}

function showReply(parentId, trigger) {
  replyingToId = parentId;
  replyTrigger = trigger;
  const nickname = trigger.closest(".comment-item").querySelector(".cmt-user").textContent;

  // 답글 표시 UI 업데이트
  const replyIndicator = document.getElementById("reply-indicator");
  if (replyIndicator) {
    replyIndicator.innerHTML = `
            <span>${escapeHtml(t("reply_to", { nickname }))}</span>
            <button onclick="cancelReply()" class="btn-cancel-reply">
                <i class="fa-solid fa-xmark"></i> ${t("cancel_reply")}
            </button>`;
    replyIndicator.style.display = "flex";
  }
}

/**
 * 답글 취소
 */
function cancelReply(restoreFocus = true) {
  stopReplyLayout();
  const parentId = replyingToId;
  const trigger = replyTrigger;
  replyingToId = null;
  replyTrigger = null;

  const replyIndicator = document.getElementById("reply-indicator");
  if (replyIndicator) {
    replyIndicator.innerHTML = "";
    replyIndicator.style.display = "none";
  }

  if (restoreFocus && trigger) {
    const replacement = document.getElementById(`comment-${parentId}`)?.querySelector(".btn-reply");
    (trigger.isConnected ? trigger : replacement || document.getElementById("cmt-content")).focus();
  }
}

function ownComment(id) {
  return (
    !!memberId &&
    lastPage &&
    [...lastPage.comments, ...lastPage.replies].some(
      (row) => row.id === id && row.mine === true && !row.deleted_at,
    )
  );
}

async function mutate(operation, args, success) {
  if (!memberId || writing) return;
  const version = sessionVersion;
  const profile = nicknameVersion;
  writing = true;
  try {
    const session = await window.MoonyAuth.session();
    if (version !== sessionVersion) return;
    if (userId(session) !== memberId) {
      lockSession();
      await applySession(session);
      return;
    }
    // Never replace a newer subscription with an older preflight response.
    if (profile === nicknameVersion) updateProfile(session);
    if (operation === "create") {
      if (!memberNickname || profileNickname(session) !== memberNickname) return;
      args = { ...args, nickname: memberNickname };
    }
    const result = await window.MoonyAuth.comment(APP, operation, args);
    if (version !== sessionVersion) return;
    if (!Number.isSafeInteger(result?.id) || (args.id && args.id !== result.id)) throw new Error();
    if (operation === "create" && replyingToId === args.parent_id &&
        document.getElementById("cmt-content").value.trim() === args.content) {
      clearDraft();
      draftOwner = memberId;
    }
    if (operation === "delete" && replyingToId === args.id) cancelReply(false);
    showStatus(success);
    await fetchComments(operation === "create" && !args.parent_id ? 1 : currentCommentPage);
  } catch {
    if (version !== sessionVersion) return;
    showStatus("fail");
    // Unknown outcome: never resubmit. Re-read the public page without stale permissions.
    await refreshSession();
  } finally {
    if (version === sessionVersion) writing = false;
  }
}

function handleDelete(id) {
  if (!ownComment(id) || !confirm(t("delete_confirm"))) return;
  return mutate("delete", { id }, "delete_success");
}

function handleEdit(id, oldContent) {
  if (!ownComment(id)) return;
  const input = prompt(t("edit_prompt"), oldContent);
  if (input === null) return;
  const content = input.trim();
  if (!content || content.length > 500)
    return showStatus(content ? "comment_too_long" : "comment_empty");
  return mutate("update", { id, content }, "update_success");
}

function postComment() {
  if (!memberId || !memberNickname) return;
  const bodyField = document.getElementById("cmt-content");
  const content = bodyField.value.trim();
  if (!content || content.length > 500) {
    showStatus(content ? "comment_too_long" : "content_empty");
    return bodyField.focus();
  }
  return mutate("create", { content, parent_id: replyingToId }, "post_success");
}

function escapeHtml(text) {
  if (!text) return "";
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * 더보기 메뉴 토글
 */
function setMenuExpanded(trigger, expanded) {
  const menu = document.getElementById(trigger.getAttribute("aria-controls"));
  if (menu) {
    menu.classList.toggle("show", expanded);
    trigger.setAttribute("aria-expanded", String(expanded));
  }
}

function closeCommentMenus(except) {
  for (const trigger of document.querySelectorAll('.btn-more[aria-expanded="true"]')) {
    if (trigger !== except) setMenuExpanded(trigger, false);
  }
}

function toggleMenu(event) {
  event.stopPropagation();
  const trigger = event.currentTarget;
  const expanded = trigger.getAttribute("aria-expanded") !== "true";
  closeCommentMenus(trigger);
  setMenuExpanded(trigger, expanded);
}

document.addEventListener("click", (event) => {
  stopReplyLayout();
  if (!event.target.closest?.(".more-menu-container")) closeCommentMenus();
});

document.addEventListener("keydown", (event) => {
  cancelCommentReturn();
  if (event.key !== "Escape") return;
  commentIntent = null;
  const container = event.target.closest?.(".more-menu-container");
  const trigger = container?.querySelector('.btn-more[aria-expanded="true"]');
  if (!trigger) return;

  event.preventDefault();
  setMenuExpanded(trigger, false);
  trigger.focus();
});

window.toggleMenu = toggleMenu;
window.postComment = postComment;
window.fetchComments = fetchComments;
window.handleEdit = handleEdit;
window.handleDelete = handleDelete;
window.startReply = startReply;
window.cancelReply = cancelReply;

function loadInitialData() {
  if (!document.getElementById("comment-list")) return;
  consumeReturn();
  window.addEventListener("moony:before-login", saveReturn);
  document.querySelector('.comment-section-wrapper label[for="cmt-content"]')?.addEventListener("click", (event) => {
    event.preventDefault();
    document.getElementById(memberId && memberNickname ? "cmt-content" : "comment-login-message").focus();
  });
  for (const provider of ["google", "kakao"]) {
    document.getElementById("comment-" + provider).onclick = async () => {
      try {
        await window.MoonyAuth.login({ provider, app: APP, lang: document.documentElement.lang });
      } catch {
        showStatus("offline");
        refreshSession();
      }
    };
  }
  const header = document.querySelector("moony-studio-header");
  if (header) {
    new MutationObserver(updateLoginUi).observe(header, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-moony-auth"],
    });
  }
  window.addEventListener("pagehide", () => {
    suspended = true;
    commentIntent = null;
    cancelCommentReturn();
    lockSession();
    clearDraft();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted || suspended) {
      suspended = false;
      try {
        window.sessionStorage.removeItem(RETURN_KEY);
      } catch {}
      refreshSession();
    }
  });
  window.addEventListener("focus", () => {
    if (!suspended) refreshSession();
  });
  document.addEventListener("visibilitychange", () => {
    suspended = document.visibilityState === "hidden";
    if (suspended) lockSession();
    else refreshSession();
  });
  try {
    subscribed = typeof window.MoonyAuth.subscribe(sessionChanged) === "function";
  } catch {
    lockSession();
    return fetchComments();
  }
  refreshSession();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", loadInitialData);
} else {
  loadInitialData();
}
