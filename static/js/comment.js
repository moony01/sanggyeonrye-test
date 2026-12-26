/**
 * =========================================================================================
 *  Supabase 클라이언트 설정
 *  - 정적 사이트(Jekyll) 환경에서 .env 사용이 제한되므로, Anon Key를 직접 사용합니다.
 * =========================================================================================
 */
const SUPABASE_URL = "https://eevckvdicfhqxywixznt.supabase.co";
const SUPABASE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVldmNrdmRpY2ZocXh5d2l4em50Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY4NjQwMjQsImV4cCI6MjA4MjQ0MDAyNH0.idh6w8dJ-8Rjdh9aB3DuaYofnO78fNBPuSOG8QoqKqM";

let supabaseClient = null;

function getSupabase() {
  if (supabaseClient) return supabaseClient;

  if (window.supabase) {
    try {
      supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
      console.log("✅ Supabase 클라이언트 초기화 완료");
    } catch (e) {
      console.error("❌ Supabase 클라이언트 초기화 실패:", e);
    }
  } else {
    console.warn(
      "⚠️ window.supabase를 찾을 수 없습니다. CDN 스크립트를 확인하세요.",
    );
  }
  return supabaseClient;
}

const commentListElement = null;
const commentCountElement = null;

// 대댓글 관련 전역 변수
let replyingToId = null;       // 현재 답글 대상 댓글 ID
let replyTrigger = null;

// 다국어 메시지 사전
const MESSAGES = {
  ko: {
    vote_success: "{agency}에 소중한 한 표 꾹! 투표가 완료되었습니다.",
    vote_duplicate: "이미 투표하셨습니다!",
    comment_empty: "내용을 입력해주세요.",
    nickname_empty: "닉네임을 입력해주세요.",
    content_empty: "댓글 내용을 입력해주세요.",
    comment_too_long: "댓글은 500자 이내로 작성해주세요.",
    password_prompt: "비밀번호를 입력하세요:",
    edit_prompt: "수정할 내용을 입력해주세요:",
    password_empty: "비밀번호를 입력해주세요.",
    password_wrong: "비밀번호가 일치하지 않습니다.",
    delete_success: "댓글이 삭제되었습니다.",
    deleted_comment: "삭제된 댓글입니다.",
    update_success: "댓글이 수정되었습니다.",
    post_success: "댓글이 등록되었습니다!",
    fail: "오류가 발생했습니다.",
    vote_limit: "오늘은 이미 3번 투표하셨어요! 내일 다시 투표해주세요.",
    vote_remain: "투표 완료! (오늘 남은 횟수: {count}회)",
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
    replies_read_error: "답글을 불러오지 못했습니다.",
    retry_read: "다시 시도",
  },
  en: {
    vote_success: "Voted for {agency}! Thank you.",
    vote_duplicate: "You have already voted!",
    comment_empty: "Please enter content.",
    nickname_empty: "Please enter nickname.",
    content_empty: "Please enter comment content.",
    comment_too_long: "Comment must be within 500 characters.",
    password_prompt: "Enter password:",
    edit_prompt: "Enter new content:",
    password_empty: "Please enter password.",
    password_wrong: "Incorrect password.",
    delete_success: "Comment deleted.",
    deleted_comment: "This comment was deleted.",
    update_success: "Comment updated.",
    post_success: "Comment posted!",
    fail: "An error occurred.",
    vote_limit:
      "You've already voted 3 times today! Please come back tomorrow.",
    vote_remain: "Voted! ({count} votes remaining today)",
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
    replies_read_error: "Could not load replies.",
    retry_read: "Retry",
  },
  ja: {
    vote_success: "{agency}に投票しました！ありがとうございます。",
    vote_duplicate: "すでに投票済みです！",
    comment_empty: "内容を入力してください。",
    nickname_empty: "ニックネームを入力してください。",
    content_empty: "コメント内容を入力してください。",
    comment_too_long: "コメントは500文字以内で入力してください。",
    password_prompt: "パスワードを入力してください：",
    edit_prompt: "修正する内容を入力してください：",
    password_empty: "パスワードを入力してください。",
    password_wrong: "パスワードが一致しません。",
    delete_success: "コメントが削除されました。",
    deleted_comment: "削除されたコメントです。",
    update_success: "コメントが修正されました。",
    post_success: "コメントが登録されました！",
    fail: "エラーが発生しました。",
    vote_limit: "本日はすでに3回投票しました！明日またお願いします。",
    vote_remain: "投票しました！（本日残り{count}回）",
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
    replies_read_error: "返信を読み込めませんでした。",
    retry_read: "再試行",
  },
  zh: {
    vote_success: "已给{agency}投票！谢谢。",
    vote_duplicate: "您已经投过票了！",
    comment_empty: "请输入内容。",
    nickname_empty: "请输入昵称。",
    content_empty: "请输入评论内容。",
    comment_too_long: "评论请控制在500字以内。",
    password_prompt: "请输入密码：",
    edit_prompt: "请输入修改内容：",
    password_empty: "请输入密码。",
    password_wrong: "密码不正确。",
    delete_success: "评论已删除。",
    deleted_comment: "此评论已删除。",
    update_success: "评论已修改。",
    post_success: "评论已发布！",
    fail: "发生错误。",
    vote_limit: "您今天已经投票3次了！请明天再来。",
    vote_remain: "投票成功！（今天还剩{count}次）",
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
    replies_read_error: "无法加载回复。",
    retry_read: "重试",
  },
  es: {
    vote_success: "¡Votado por {agency}! Gracias.",
    vote_duplicate: "¡Ya has votado!",
    comment_empty: "Por favor ingresa contenido.",
    nickname_empty: "Por favor ingresa apodo.",
    content_empty: "Por favor ingresa contenido.",
    comment_too_long: "Máx 500 caracteres.",
    password_prompt: "Ingresa la contraseña:",
    edit_prompt: "Ingresa nuevo contenido:",
    password_empty: "Ingresa la contraseña.",
    password_wrong: "Contraseña incorrecta.",
    delete_success: "Eliminado.",
    update_success: "Actualizado.",
    post_success: "¡Publicado!",
    fail: "Error.",
    vote_limit: "¡Ya has votado 3 veces hoy! Vuelve mañana.",
    vote_remain: "¡Votado! (Quedan {count} votos hoy)",
    reply: "Responder",
    reply_to: "Responder a {nickname}",
    cancel_reply: "Cancelar",
  },
  fr: {
    vote_success: "A voté pour {agency} !",
    vote_duplicate: "Déjà voté !",
    comment_empty: "Entrez du contenu.",
    nickname_empty: "Entrez un pseudo.",
    content_empty: "Entrez un commentaire.",
    comment_too_long: "Max 500 caractères.",
    password_prompt: "Mot de passe :",
    edit_prompt: "Nouveau contenu :",
    password_empty: "Entrez le mot de passe.",
    password_wrong: "Mot de passe incorrect.",
    delete_success: "Supprimé.",
    update_success: "Mis à jour.",
    post_success: "Publié !",
    fail: "Erreur.",
    vote_limit: "Vous avez déjà voté 3 fois aujourd'hui ! Revenez demain.",
    vote_remain: "Voté ! (Il reste {count} votes aujourd'hui)",
    reply: "Repondre",
    reply_to: "Repondre a {nickname}",
    cancel_reply: "Annuler",
  },
  de: {
    vote_success: "Für {agency} gestimmt!",
    vote_duplicate: "Bereits abgestimmt!",
    comment_empty: "Inhalt eingeben.",
    nickname_empty: "Nickname eingeben.",
    content_empty: "Kommentar eingeben.",
    comment_too_long: "Max 500 Zeichen.",
    password_prompt: "Passwort:",
    edit_prompt: "Neuer Inhalt:",
    password_empty: "Passwort eingeben.",
    password_wrong: "Falsches Passwort.",
    delete_success: "Gelöscht.",
    update_success: "Aktualisiert.",
    post_success: "Veröffentlicht!",
    fail: "Fehler.",
    vote_limit:
      "Sie haben heute bereits 3 Mal abgestimmt! Kommen Sie morgen wieder.",
    vote_remain: "Abgestimmt! (Noch {count} Stimmen heute)",
    reply: "Antworten",
    reply_to: "Antwort an {nickname}",
    cancel_reply: "Abbrechen",
  },
  id: {
    vote_success: "Memilih {agency}!",
    vote_duplicate: "Sudah memilih!",
    comment_empty: "Masukkan konten.",
    nickname_empty: "Masukkan nama panggilan.",
    content_empty: "Masukkan komentar.",
    comment_too_long: "Maks 500 karakter.",
    password_prompt: "Kata sandi:",
    edit_prompt: "Konten baru:",
    password_empty: "Masukkan kata sandi.",
    password_wrong: "Kata sandi salah.",
    delete_success: "Dihapus.",
    deleted_comment: "Komentar ini telah dihapus.",
    update_success: "Diperbarui.",
    post_success: "Terposting!",
    fail: "Kesalahan.",
    vote_limit: "Anda sudah memilih 3 kali hari ini! Silakan kembali besok.",
    vote_remain: "Sudah memilih! (Tersisa {count} suara hari ini)",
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
    replies_read_error: "Balasan tidak dapat dimuat.",
    retry_read: "Coba lagi",
  },
  vi: {
    vote_success: "Đã chọn {agency}!",
    vote_duplicate: "Đã chọn rồi!",
    comment_empty: "Nhập nội dung.",
    nickname_empty: "Nhập biệt danh.",
    content_empty: "Nhập bình luận.",
    comment_too_long: "Tối đa 500 ký tự.",
    password_prompt: "Mật khẩu:",
    edit_prompt: "Nội dung mới:",
    password_empty: "Nhập mật khẩu.",
    password_wrong: "Sai mật khẩu.",
    delete_success: "Đã xóa.",
    deleted_comment: "Bình luận này đã bị xóa.",
    update_success: "Đã cập nhật.",
    post_success: "Đã đăng!",
    fail: "Lỗi.",
    vote_limit: "Bạn đã bình chọn 3 lần hôm nay! Hãy quay lại vào ngày mai.",
    vote_remain: "Đã bình chọn! (Còn lại {count} lần hôm nay)",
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
    replies_read_error: "Không tải được câu trả lời.",
    retry_read: "Thử lại",
  },
  // Fallback for others (simple English map)
  pl: {
    vote_success: "Zagłosowano na {agency}!",
    vote_duplicate: "Już głosowałeś!",
    comment_empty: "Wpisz treść.",
    nickname_empty: "Wpisz nick.",
    content_empty: "Wpisz komentarz.",
    comment_too_long: "Maks 500 znaków.",
    password_prompt: "Hasło:",
    edit_prompt: "Nowa treść:",
    password_empty: "Podaj hasło.",
    password_wrong: "Złe hasło.",
    delete_success: "Usunięto.",
    update_success: "Zaktualizowano.",
    post_success: "Opublikowano!",
    fail: "Błąd.",
    vote_limit: "Głosowałeś już 3 razy dzisiaj! Wróć jutro.",
    vote_remain: "Zagłosowano! (Pozostało {count})",
  },
  nl: {
    vote_success: "Gestemd op {agency}!",
    vote_duplicate: "Al gestemd!",
    comment_empty: "Inhoud invullen.",
    nickname_empty: "Naam invullen.",
    content_empty: "Reactie invullen.",
    comment_too_long: "Max 500 tekens.",
    password_prompt: "Wachtwoord:",
    edit_prompt: "Nieuwe inhoud:",
    password_empty: "Wachtwoord invullen.",
    password_wrong: "Fout wachtwoord.",
    delete_success: "Verwijderd.",
    update_success: "Aangepast.",
    post_success: "Geplaatst!",
    fail: "Fout.",
    vote_limit: "Je hebt vandaag al 3 keer gestemd! Kom morgen terug.",
    vote_remain: "Gestemd! (Nog {count} vandaag)",
  },
  pt: {
    vote_success: "Votou na {agency}!",
    vote_duplicate: "Já votou!",
    comment_empty: "Insira conteúdo.",
    nickname_empty: "Insira apelido.",
    content_empty: "Insira comentário.",
    comment_too_long: "Máx 500 caracteres.",
    password_prompt: "Senha:",
    edit_prompt: "Novo conteúdo:",
    password_empty: "Insira a senha.",
    password_wrong: "Senha incorreta.",
    delete_success: "Removido.",
    update_success: "Atualizado.",
    post_success: "Publicado!",
    fail: "Erro.",
    vote_limit: "Você já votou 3 vezes hoje! Volte amanhã.",
    vote_remain: "Votado! (Restam {count} votos hoje)",
  },
  ru: {
    vote_success: "Голос за {agency}!",
    vote_duplicate: "Уже голосовали!",
    comment_empty: "Введите текст.",
    nickname_empty: "Введите ник.",
    content_empty: "Введите комментарий.",
    comment_too_long: "Макс 500.",
    password_prompt: "Пароль:",
    edit_prompt: "Новый текст:",
    password_empty: "Введите пароль.",
    password_wrong: "Неверный пароль.",
    delete_success: "Удалено.",
    update_success: "Обновлено.",
    post_success: "Опубликовано!",
    fail: "Ошибка.",
    vote_limit: "Вы уже проголосовали 3 раза сегодня! Приходите завтра.",
    vote_remain: "Проголосовано! (Осталось {count})",
  },
  tr: {
    vote_success: "{agency} oylandı!",
    vote_duplicate: "Zaten oy verdiniz!",
    comment_empty: "İçerik girin.",
    nickname_empty: "Takma ad girin.",
    content_empty: "Yorum girin.",
    comment_too_long: "Maks 500.",
    password_prompt: "Şifre:",
    edit_prompt: "Yeni içerik:",
    password_empty: "Şifre girin.",
    password_wrong: "Yanlış şifre.",
    delete_success: "Silindi.",
    update_success: "Güncellendi.",
    post_success: "Yayınlandı!",
    fail: "Hata.",
    vote_limit: "Bugün zaten 3 kez oy verdiniz! Yarın tekrar gelin.",
    vote_remain: "Oy verildi! (Bugün kalan {count})",
  },
  uk: {
    vote_success: "Голос за {agency}!",
    vote_duplicate: "Вже голосували!",
    comment_empty: "Введіть текст.",
    nickname_empty: "Введіть нік.",
    content_empty: "Введіть коментар.",
    comment_too_long: "Макс 500.",
    password_prompt: "Пароль:",
    edit_prompt: "Новий текст:",
    password_empty: "Введіть пароль.",
    password_wrong: "Невірний пароль.",
    delete_success: "Видалено.",
    update_success: "Оновлено.",
    post_success: "Опубліковано!",
    fail: "Помилка.",
    vote_limit: "Ви вже проголосували 3 рази сьогодні! Приходьте завтра.",
    vote_remain: "Проголосовано! (Залишилось {count})",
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

// ============================================================================
// 투표 기능 제거됨 (2025.01.28)
// - fetchVoteCounts(), updateVoteUI(), handleReaction() 함수 삭제
// - 필요 시 git history에서 복구 가능
// ============================================================================

/**
 * [Async] 댓글 목록 불러오기
 * - 비밀번호 제외하고 조회
 */
const ITEMS_PER_PAGE = 10;
const COMMENT_FIELDS = "id, created_at, nickname, content, face_type, parent_id, deleted_at";
let currentCommentPage = 1;
let commentRequest = 0;
let hasCommentPage = false;

async function fetchComments(page = 1, pageButton = null) {
  const list = document.getElementById("comment-list");
  if (!list) return;

  const request = ++commentRequest;
  const from = (page - 1) * ITEMS_PER_PAGE;
  const to = from + ITEMS_PER_PAGE - 1;
  const client = getSupabase();

  let comments, count;
  try {
    if (!client) throw new Error("Comments client unavailable");
    const response = await client
      .from("sgt_comments")
      .select(COMMENT_FIELDS, {
        count: "exact",
      })
      .is("parent_id", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);

    if (response.error || !Array.isArray(response.data) || !Number.isInteger(response.count)) {
      throw new Error("Comments response unavailable");
    }
    comments = response.data;
    count = response.count;
  } catch {
    if (request === commentRequest) showCommentReadError(page, "comments_read_error", pageButton);
    return;
  }

  if (request !== commentRequest) return;

  const lastPage = Math.max(1, Math.ceil(count / ITEMS_PER_PAGE));
  if (page > lastPage) return fetchComments(lastPage, pageButton);

  let replies = [];
  if (comments.length) {
    try {
      const response = await client
        .from("sgt_comments")
        .select(COMMENT_FIELDS)
        .in("parent_id", comments.map((comment) => comment.id))
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });

      if (response.error || !Array.isArray(response.data)) {
        throw new Error("Replies response unavailable");
      }
      replies = response.data;
    } catch {
      if (request !== commentRequest) return;
      if (!hasCommentPage) renderCommentPage(comments, [], count, page);
      showCommentReadError(page, "replies_read_error", pageButton);
      return;
    }
  }

  if (request !== commentRequest) return;

  const active = document.activeElement;
  const fromRetry = active === document.getElementById("comment-read-retry");
  const focusedPagination = active.closest("#pagination-container");
  renderCommentPage(comments, replies, count, page);
  document.getElementById("comment-read-error").hidden = true;
  document.getElementById("comment-read-message").textContent = "";

  if (fromRetry || (focusedPagination && (!active.isConnected || active.disabled))) {
    const currentButton = document.querySelector('#pagination-container [aria-current="page"]');
    (pageButton && currentButton ? currentButton : list).focus({ preventScroll: true });
  }
}

function renderCommentPage(comments, replies, count, page) {
  document.getElementById("comment-count").textContent = count;
  renderComments(comments, replies);
  renderPagination(count, page);
  currentCommentPage = page;
  hasCommentPage = true;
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

  error.classList.toggle("pagination-read-error-below", below >= height || (above < height && below > above));

  const notice = error.getBoundingClientRect();
  // In a wrapped pager, other page numbers can already sit outside the viewport.
  const button = (pager.querySelector(".page-btn:focus") || pageButton)?.getBoundingClientRect() ?? notice;
  const start = Math.min(notice.top, button.top);
  const end = Math.max(notice.bottom, button.bottom);
  const offset = end > bottom ? Math.ceil(end - bottom) : Math.min(0, Math.floor(start - top));
  if (offset) window.scrollBy({ top: offset, behavior: "instant" });
}

window.addEventListener("resize", () => {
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

function renderComments(comments, replies) {
  const listEl = document.getElementById("comment-list");

  if (comments.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon" aria-hidden="true">💬</span>
        <p>${t("empty_list")}</p>
      </div>`;
    return;
  }

  // 대댓글을 parent_id별로 그룹화
  const repliesByParent = {};
  replies.forEach((reply) => {
    if (!repliesByParent[reply.parent_id]) {
      repliesByParent[reply.parent_id] = [];
    }
    repliesByParent[reply.parent_id].push(reply);
  });

  const html = comments
    .map((comment) => {
      const commentReplies = repliesByParent[comment.id] || [];
      return renderSingleComment(comment, false) + renderReplies(commentReplies);
    })
    .join("");

  if (listEl) listEl.innerHTML = html;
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
                <div class="more-menu-container">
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
                </div>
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

  // 입력창으로 포커스
  const contentEl = document.getElementById("cmt-content");
  if (contentEl) contentEl.focus();
}

/**
 * 답글 취소
 */
function cancelReply(restoreFocus = true) {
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

/**
 * [Async] 댓글 삭제
 * - 사용자에게 비밀번호 입력 요구 -> RPC 'delete_sgt_comment' 호출
 */
async function handleDelete(id) {
  const password = prompt(t("password_prompt"));
  if (!password) return;

  getSupabase();
  if (!supabaseClient) return;

  try {
    const { data: success, error } = await supabaseClient.rpc(
      "delete_sgt_comment",
      {
        row_id: id,
        password_input: password,
      },
    );

    if (error) throw error;

    if (success) {
      if (replyingToId === id) cancelReply(false);
      alert(t("delete_success"));
      await fetchComments(currentCommentPage);
    } else {
      alert(t("password_wrong"));
    }
  } catch {
    alert(t("fail"));
  }
}

/**
 * [Async] 댓글 수정
 * - 비밀번호 및 새 내용 입력 요구 -> RPC 'update_sgt_comment' 호출
 */
async function handleEdit(id, oldContent) {
  const password = prompt(t("password_prompt"));
  if (!password) return;

  const newContent = prompt(t("edit_prompt"), oldContent);
  if (newContent === null) return;
  if (newContent.trim() === "") {
    alert(t("comment_empty"));
    return;
  }
  if (newContent.trim().length > 500) {
    alert(t("comment_too_long"));
    return;
  }

  getSupabase();
  if (!supabaseClient) return;

  try {
    const { data: success, error } = await supabaseClient.rpc(
      "update_sgt_comment",
      {
        row_id: id,
        password_input: password,
        new_content: newContent.trim(),
      },
    );

    if (error) throw error;

    if (success) {
      alert(t("update_success"));
      await fetchComments(currentCommentPage);
    } else {
      alert(t("password_wrong"));
    }
  } catch {
    alert(t("fail"));
  }
}

/**
 * [Async] 댓글 작성
 */
async function postComment() {
  getSupabase();
  if (!supabaseClient) {
    alert(t("fail"));
    return;
  }

  const facetype = document.getElementById("cmt-facetype").value;
  const nickname = document.getElementById("cmt-nickname").value.trim();
  const password = document.getElementById("cmt-password").value.trim();
  const content = document.getElementById("cmt-content").value.trim();

  if (!nickname) {
    alert(t("nickname_empty"));
    document.getElementById("cmt-nickname").focus();
    return;
  }
  if (!password) {
    alert(t("password_empty"));
    document.getElementById("cmt-password").focus();
    return;
  }
  if (!content) {
    alert(t("content_empty"));
    document.getElementById("cmt-content").focus();
    return;
  }

  // 500자 제한 유효성 체크
  if (content.length > 500) {
    alert(t("comment_too_long"));
    document.getElementById("cmt-content").focus();
    return;
  }

  try {
    const insertPayload = {
      nickname: nickname,
      password: password,
      content: content,
      face_type: facetype,
      parent_id: replyingToId, // 대댓글인 경우 parent_id 설정
    };

    const { error } = await supabaseClient
      .from("sgt_comments")
      .insert([insertPayload]);

    if (error) throw error;

    document.getElementById("cmt-nickname").value = "";
    document.getElementById("cmt-password").value = "";
    document.getElementById("cmt-content").value = "";
    document.getElementById("cmt-facetype").value = "unknown";

    // 답글 상태 초기화
    cancelReply(false);

    alert(t("post_success"));
    fetchComments();
  } catch {
    alert(t("fail"));
  }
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
  if (!event.target.closest?.(".more-menu-container")) closeCommentMenus();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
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

/**
 * 페이지 로드 초기화
 */
function loadInitialData() {
  console.log("🔄 초기 데이터 로딩...");

  // 댓글 섹션 로드
  if (document.getElementById("comment-list")) {
    fetchComments();
  }
}

// DOMContentLoaded 이벤트 리스너
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", loadInitialData);
} else {
  // 이미 로드된 경우 즉시 실행
  loadInitialData();
}
