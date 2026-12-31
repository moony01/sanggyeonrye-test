let tmURL;
// K-Pop Face Test 모델 (백업)
// const urlMale = "https://teachablemachine.withgoogle.com/models/9yhf9-8B7/"; // K-Pop 남자용 v2
// const urlFemale = "https://teachablemachine.withgoogle.com/models/Fq3_K1cua/"; // K-Pop 여자용 v2

// 상견례 테스트 모델
const urlMale = "https://teachablemachine.withgoogle.com/models/8foToA5zL/"; // 상견례 남자용 모델
const urlFemale = "https://teachablemachine.withgoogle.com/models/9zyVty-0p/"; // 상견례 여자용 모델
let model;
// Deferred comment restoration can run before DOMContentLoaded.
let langType = document.documentElement.lang || location.pathname.split("/")[2];
let langYn = "";
let loc =
  window.location.href.split("/")[0] +
  "//" +
  window.location.href.split("/")[2] +
  "/" +
  window.location.href.split("/")[3] +
  "/";
var deferredPrompt;

// T1.2: 결과 이미지 저장/공유를 위한 전역 변수
var currentAgency = ""; // 현재 결과 코드 (freepass, reject)
var currentResultTitle = ""; // 결과 제목 (예: "프리패스상")
var currentResultExplain = ""; // 해시태그 설명
var currentResultCeleb = ""; // 닮은 연예인
var currentPredictions = []; // T1.10: AI 예측 결과 배열 (퍼센트 바 차트용)

/**
 * 동적 광고 로드 함수
 * 숨겨진 모달에서 광고가 로드되지 않는 문제 해결
 * @param {string} containerId - 광고를 넣을 컨테이너 ID
 * @param {string} adSlot - AdSense 슬롯 ID
 * @param {string} adFormat - 광고 포맷 (auto, rectangle 등)
 */
function fnLoadDynamicAd(containerId, adSlot, adFormat) {
  var container = document.getElementById(containerId);
  if (!container) return;

  // 모달이 완전히 렌더링된 후 광고 로드 (레이아웃 계산 대기)
  setTimeout(function() {
    // 기존 광고 제거
    container.innerHTML = '';

    // 컨테이너에 명시적 width 설정 (AdSense가 크기 감지 가능하도록)
    container.style.width = '100%';

    // 새 광고 요소 생성
    var ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.style.width = '100%';
    ins.style.minHeight = '100px';
    ins.setAttribute('data-ad-client', 'ca-pub-8955182453510440');
    ins.setAttribute('data-ad-slot', adSlot);
    ins.setAttribute('data-ad-format', adFormat || 'auto');
    ins.setAttribute('data-full-width-responsive', 'true');

    container.appendChild(ins);

    // 광고 로드 (추가 지연으로 레이아웃 확정 보장)
    requestAnimationFrame(function() {
      try {
        (adsbygoogle = window.adsbygoogle || []).push({});
      } catch (e) {
        console.log('AdSense error:', e);
      }
    });
  }, 300); // 300ms 지연으로 모달 transition 완료 대기
}

// 다국어 결과 메시지 (6개 언어 지원)
var RESULT_MESSAGES = {
  freepass: {
    male: {
      ko: {
        title: "프리패스상",
        explain: "#첫인상100점 #호감형비주얼 #부모님_극찬예약 #사위상_찐",
        celeb: "닮은 연예인: 박보검, 송중기, 임시완, 진(BTS), 차은우"
      },
      en: {
        title: "Free Pass Type",
        explain: "#FirstImpression100 #LikeableVisual #ParentsApproved #IdealSonInLaw",
        celeb: "Similar celebrities: Park Bo-gum, Song Joong-ki, Im Si-wan, Jin(BTS), Cha Eun-woo"
      },
      ja: {
        title: "フリーパス相",
        explain: "#第一印象100点 #好感度ビジュアル #両親絶賛 #理想の婿タイプ",
        celeb: "似ている芸能人: パク・ボゴム、ソン・ジュンギ、イム・シワン、ジン(BTS)、チャ・ウヌ"
      },
      zh: {
        title: "通行证相",
        explain: "#第一印象100分 #好感型颜值 #父母赞不绝口 #理想女婿相",
        celeb: "相似艺人: 朴宝剑、宋仲基、任时完、Jin(BTS)、车银优"
      },
      vi: {
        title: "Tướng Đỗ Ngay",
        explain: "#ẤnTượngĐầu100Điểm #NgoạiHìnhDễMến #BốMẹKhenNgợi #RểLýTưởng",
        celeb: "Nghệ sĩ tương tự: Park Bo-gum, Song Joong-ki, Im Si-wan, Jin(BTS), Cha Eun-woo"
      },
      id: {
        title: "Tipe Lolos",
        explain: "#KesanPertama100 #VisualDisukai #DisetujuiOrangtua #MenantudambaanIdeal",
        celeb: "Selebriti serupa: Park Bo-gum, Song Joong-ki, Im Si-wan, Jin(BTS), Cha Eun-woo"
      }
    },
    female: {
      ko: {
        title: "프리패스상",
        explain: "#첫인상100점 #청순호감형 #부모님_극찬예약 #며느리상_찐",
        celeb: "닮은 연예인: 김민주(아이즈원), 미나(트와이스), 박보영, 박은빈, 카즈하(르세라핌), 효정(오마이걸)"
      },
      en: {
        title: "Free Pass Type",
        explain: "#FirstImpression100 #PureAndLikeable #ParentsApproved #IdealDaughterInLaw",
        celeb: "Similar celebrities: Kim Min-ju(IZ*ONE), Mina(TWICE), Park Bo-young, Park Eun-bin, Kazuha(LE SSERAFIM), Hyojung(OH MY GIRL)"
      },
      ja: {
        title: "フリーパス相",
        explain: "#第一印象100点 #清純好感型 #両親絶賛 #理想の嫁タイプ",
        celeb: "似ている芸能人: キム・ミンジュ(IZ*ONE)、ミナ(TWICE)、パク・ボヨン、パク・ウンビン、カズハ(LE SSERAFIM)、ヒョジョン(OH MY GIRL)"
      },
      zh: {
        title: "通行证相",
        explain: "#第一印象100分 #清纯好感型 #父母赞不绝口 #理想儿媳相",
        celeb: "相似艺人: 金玟周(IZ*ONE)、Mina(TWICE)、朴宝英、朴恩斌、Kazuha(LE SSERAFIM)、孝定(OH MY GIRL)"
      },
      vi: {
        title: "Tướng Đỗ Ngay",
        explain: "#ẤnTượngĐầu100Điểm #TrongSángDễThương #BốMẹKhenNgợi #DâuLýTưởng",
        celeb: "Nghệ sĩ tương tự: Kim Min-ju(IZ*ONE), Mina(TWICE), Park Bo-young, Park Eun-bin, Kazuha(LE SSERAFIM), Hyojung(OH MY GIRL)"
      },
      id: {
        title: "Tipe Lolos",
        explain: "#KesanPertama100 #MurnidanDisukai #DisetujuiOrangtua #MenantuIdamaan",
        celeb: "Selebriti serupa: Kim Min-ju(IZ*ONE), Mina(TWICE), Park Bo-young, Park Eun-bin, Kazuha(LE SSERAFIM), Hyojung(OH MY GIRL)"
      }
    }
  },
  reject: {
    male: {
      ko: {
        title: "문전박대상",
        explain: "#개성파미남 #강렬한첫인상 #알고보면_반전매력 #독보적비주얼",
        celeb: "닮은 연예인: 덱스, 뷔(BTS), 산(에이티즈), 연준(투바투), 창균(몬스타엑스)"
      },
      en: {
        title: "Rejected Type",
        explain: "#UniqueHandsome #StrongFirstImpression #HiddenCharm #DistinctiveVisual",
        celeb: "Similar celebrities: Dex, V(BTS), San(ATEEZ), Yeonjun(TXT), Changkyun(MONSTA X)"
      },
      ja: {
        title: "門前払い相",
        explain: "#個性派イケメン #強烈な第一印象 #知れば反転魅力 #唯一無二ビジュアル",
        celeb: "似ている芸能人: デックス、V(BTS)、サン(ATEEZ)、ヨンジュン(TXT)、チャンギュン(MONSTA X)"
      },
      zh: {
        title: "拒之门外相",
        explain: "#个性帅哥 #强烈第一印象 #了解后反转魅力 #独特颜值",
        celeb: "相似艺人: Dex、V(BTS)、San(ATEEZ)、然俊(TXT)、I.M(MONSTA X)"
      },
      vi: {
        title: "Tướng Bị Từ Chối",
        explain: "#ĐẹpTraiCáTính #ẤnTượngMạnh #MagLựcẨnGiấu #NgoạiHìnhĐộcĐáo",
        celeb: "Nghệ sĩ tương tự: Dex, V(BTS), San(ATEEZ), Yeonjun(TXT), Changkyun(MONSTA X)"
      },
      id: {
        title: "Tipe Ditolak",
        explain: "#TampanUnik #KesanPertamaKuat #PesonaTeresembunyi #VisualKhas",
        celeb: "Selebriti serupa: Dex, V(BTS), San(ATEEZ), Yeonjun(TXT), Changkyun(MONSTA X)"
      }
    },
    female: {
      ko: {
        title: "문전박대상",
        explain: "#도도미녀 #시크한매력 #첫인상은_좀_쎄보임 #알고보면_반전매력",
        celeb: "닮은 연예인: 닝닝(에스파), 미미(오마이걸), 이채영(프로미스나인), 제니(블랙핑크), 채영(트와이스)"
      },
      en: {
        title: "Rejected Type",
        explain: "#ChicBeauty #CoolCharm #StrongFirstImpression #HiddenCharm",
        celeb: "Similar celebrities: Ningning(aespa), Mimi(OH MY GIRL), Lee Chae-young(fromis_9), Jennie(BLACKPINK), Chaeyoung(TWICE)"
      },
      ja: {
        title: "門前払い相",
        explain: "#クール美女 #シックな魅力 #第一印象は強め #知れば反転魅力",
        celeb: "似ている芸能人: ニンニン(aespa)、ミミ(OH MY GIRL)、イ・チェヨン(fromis_9)、ジェニー(BLACKPINK)、チェヨン(TWICE)"
      },
      zh: {
        title: "拒之门外相",
        explain: "#高冷美女 #时尚魅力 #第一印象较强 #了解后反转魅力",
        celeb: "相似艺人: Ningning(aespa)、Mimi(OH MY GIRL)、李彩英(fromis_9)、Jennie(BLACKPINK)、彩瑛(TWICE)"
      },
      vi: {
        title: "Tướng Bị Từ Chối",
        explain: "#MỹNữKiêuSa #QuyếnRũLạnhLùng #ẤnTượngĐầuMạnh #MagLựcẨnGiấu",
        celeb: "Nghệ sĩ tương tự: Ningning(aespa), Mimi(OH MY GIRL), Lee Chae-young(fromis_9), Jennie(BLACKPINK), Chaeyoung(TWICE)"
      },
      id: {
        title: "Tipe Ditolak",
        explain: "#KecantikanChic #PesonaDingin #KesanPertamaKuat #PesonaTeresembunyi",
        celeb: "Selebriti serupa: Ningning(aespa), Mimi(OH MY GIRL), Lee Chae-young(fromis_9), Jennie(BLACKPINK), Chaeyoung(TWICE)"
      }
    }
  },
  labels: {
    freepass: {
      ko: "프리패스상", en: "Free Pass", ja: "フリーパス相", zh: "通行证相", vi: "Tướng Đỗ Ngay", id: "Tipe Lolos"
    },
    reject: {
      ko: "문전박대상", en: "Rejected", ja: "門前払い相", zh: "拒之门外相", vi: "Tướng Bị Từ Chối", id: "Tipe Ditolak"
    }
  }
};

// 언어 코드 정규화 함수
function getNormalizedLang() {
  var lang = langType || "ko";
  // 지원 언어 목록
  var supportedLangs = ["ko", "en", "ja", "zh", "vi", "id"];
  if (supportedLangs.indexOf(lang) === -1) {
    return "en"; // 지원하지 않는 언어는 영어로 대체
  }
  return lang;
}

// 결과 메시지 가져오기
function getResultMessages(resultType, isMale) {
  var lang = getNormalizedLang();
  var gender = isMale ? "male" : "female";
  var messages = RESULT_MESSAGES[resultType][gender][lang];
  if (!messages) {
    messages = RESULT_MESSAGES[resultType][gender]["en"]; // fallback to English
  }
  return messages;
}

// 라벨 텍스트 가져오기
function getLabelText(resultType) {
  var lang = getNormalizedLang();
  var label = RESULT_MESSAGES.labels[resultType][lang];
  if (!label) {
    label = RESULT_MESSAGES.labels[resultType]["en"]; // fallback to English
  }
  return label;
}

// T1.13: 다국어 Alert 메시지 (15개 언어 지원)
var ALERT_MESSAGES = {
  urlCopied: {
    ko: "URL이 복사되었습니다.",
    en: "URL copied!",
    ja: "URLがコピーされました。",
    zh: "URL已复制！",
    de: "URL kopiert!",
    es: "¡URL copiada!",
    fr: "URL copiée !",
    id: "URL disalin!",
    nl: "URL gekopieerd!",
    pl: "URL skopiowany!",
    pt: "URL copiado!",
    ru: "URL скопирован!",
    tr: "URL kopyalandı!",
    uk: "URL скопійовано!",
    vi: "Đã sao chép URL!",
  },
  completeTestFirst: {
    ko: "먼저 테스트를 완료해주세요!",
    en: "Please complete the test first!",
    ja: "まずテストを完了してください！",
    zh: "请先完成测试！",
    de: "Bitte zuerst den Test abschließen!",
    es: "¡Por favor completa el test primero!",
    fr: "Veuillez d'abord terminer le test !",
    id: "Silakan selesaikan tes terlebih dahulu!",
    nl: "Voltooi eerst de test!",
    pl: "Najpierw ukończ test!",
    pt: "Por favor, complete o teste primeiro!",
    ru: "Сначала завершите тест!",
    tr: "Lütfen önce testi tamamlayın!",
    uk: "Спочатку завершіть тест!",
    vi: "Vui lòng hoàn thành bài test trước!",
  },
  analysisFailed: {
    ko: "사진을 분석하지 못했습니다. 다른 사진으로 다시 시도해주세요.",
    en: "Could not analyze the photo. Please try another photo.",
    ja: "写真を分析できませんでした。別の写真でお試しください。",
    zh: "无法分析照片。请换一张照片重试。",
    vi: "Không thể phân tích ảnh. Vui lòng thử ảnh khác.",
    id: "Foto tidak dapat dianalisis. Silakan coba foto lain.",
  },
  imageFailed: {
    ko: "이미지 생성에 실패했습니다. 다시 시도해주세요.",
    en: "Failed to create image. Please try again.",
    ja: "画像の作成に失敗しました。もう一度お試しください。",
    zh: "图片创建失败，请重试。",
    de: "Bild konnte nicht erstellt werden. Bitte erneut versuchen.",
    es: "Error al crear la imagen. Inténtalo de nuevo.",
    fr: "Échec de la création de l'image. Veuillez réessayer.",
    id: "Gagal membuat gambar. Silakan coba lagi.",
    nl: "Kan afbeelding niet maken. Probeer opnieuw.",
    pl: "Nie udało się utworzyć obrazu. Spróbuj ponownie.",
    pt: "Falha ao criar imagem. Tente novamente.",
    ru: "Не удалось создать изображение. Попробуйте снова.",
    tr: "Görüntü oluşturulamadı. Lütfen tekrar deneyin.",
    uk: "Не вдалося створити зображення. Спробуйте ще раз.",
    vi: "Tạo ảnh thất bại. Vui lòng thử lại.",
  },
};

// 다국어 메시지 가져오기 함수
function getAlertMessage(key) {
  var lang = langType || "ko";
  if (ALERT_MESSAGES[key] && ALERT_MESSAGES[key][lang]) {
    return ALERT_MESSAGES[key][lang];
  }
  return ALERT_MESSAGES[key] ? ALERT_MESSAGES[key]["en"] : key;
}

document.addEventListener("DOMContentLoaded", function () {
  const detailModal = document.getElementById("detail-modal");
  if (detailModal) {
    detailModal.addEventListener("keydown", function (event) {
      if (event.key !== "Tab" || !detailModal.open) return;

      const controls = [...detailModal.querySelectorAll("button, a[href], input, select, textarea, [tabindex]")]
        .filter((control) => control.tabIndex >= 0 &&
          !control.matches(":disabled") && control.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      const active = document.activeElement;
      if (!first) {
        event.preventDefault();
      } else if (event.shiftKey ? active === first : active === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    });
    detailModal.addEventListener("close", function () {
      document.body.style.overflow = detailPreviousOverflow;
      clearInterval(modalProgressInterval);
      modalProgressInterval = null;
      document.getElementById("detail-analysis-btn")?.focus();
    });
  }
  var headerIcon = document.getElementById("header__icon");
  var siteCache = document.getElementById("site-cache");
  var body = document.body;

  // if(!langType == "" || !langType == null || !langType == "ko") {
  //   document.getElementsByTagName("html")[0].setAttribute("lang", langType);
  //   langYn = '../';
  // } else {
  //   document.getElementsByTagName("html")[0].setAttribute("lang", "ko");
  // }

  // 카카오 SDK 초기화 (중복 방지)
  if (typeof Kakao !== "undefined" && !Kakao.isInitialized()) {
    Kakao.init("8329cd81f78ef956d4487f90e5a4cd49");
    console.log("Kakao SDK initialized:", Kakao.isInitialized());
  }

  // null 체크 추가 (요소가 없을 경우 에러 방지)
  if (headerIcon) {
    headerIcon.addEventListener("click", function (e) {
      e.preventDefault();
      body.classList.toggle("with--sidebar");
    });
  }

  if (siteCache) {
    siteCache.addEventListener("click", function () {
      body.classList.remove("with--sidebar");
    });
  }
});

window.addEventListener("beforeinstallprompt", function (e) {
  console.log("beforeinstallprompt Event fired");
  e.preventDefault();

  // Stash the event so it can be triggered later.
  deferredPrompt = e;

  //class명 app-download 를 display:block 으로 변경
  document.querySelector(".app-download").style.display = "block";

  return false;
});

//header 메뉴 클릭시 페이지 이동
function fnMovePage(page) {
  if (page == "" || page == null) {
    location.href = loc;
  } else if (page == "blog") {
    location.href = "/";
  } else {
    window.open("https://mbtichat.info", "_blank");
  }
}

//언어 변경
function fnChangeLang(lang) {
  langType = lang.value;
  if (langType == "" || langType == null || langType == "ko") {
    location.href = loc;
  } else {
    location.href = loc + langType;
  }
}

//파일 업로드
var loadingStartTime = 0;
var MIN_LOADING_DURATION = 10000; // 메인 로딩 최소 10초
let analysisRun = 0;

function readURL(input) {
  if (!input.files || !input.files[0]) return;

  window.SgtResultSave?.begin();
  const run = ++analysisRun;
  const isMale = document.getElementById("gender").checked;
  const reader = new FileReader();
  function handleFailure() {
    if (run !== analysisRun) return;
    clearInterval(progressInterval);
    progressInterval = null;
    input.value = "";
    $(".file-upload-content, #loading, #result-area").hide();
    $(".image-upload-wrap").show();
    alert(getAlertMessage("analysisFailed"));
  }
  reader.onerror = handleFailure;
  reader.onload = async function (e) {
    if (run !== analysisRun) return;
    $(".image-upload-wrap").hide();
    $(".file-upload-content, #loading").show();
    $("#result-area").hide();
    $("#analyzing-image, #face-image").attr("src", e.target.result);
    fnLoadDynamicAd("ad-loading-slot", "7822847481", "auto");
    loadingStartTime = Date.now();
    startProgressAnimation();

    try {
      await document.getElementById("face-image").decode();
      if (run !== analysisRun) return;
      await init(isMale);
      if (run !== analysisRun) return;
      await predict(isMale, run);
      const elapsed = Date.now() - loadingStartTime;
      setTimeout(() => completeAnalysis(run), Math.max(0, MIN_LOADING_DURATION - elapsed));
    } catch (error) {
      handleFailure();
    }
  };
  reader.readAsDataURL(input.files[0]);
}

// 분석 진행 팁 메시지
var analysisTips = [
  "프리패스상은 청순하고 호감가는 첫인상이 특징입니다",
  "문전박대상은 시크하고 개성있는 매력이 특징입니다",
  "첫인상은 3초 안에 결정된다고 합니다",
  "눈매가 부드러우면 프리패스상 확률이 높아요",
  "AI가 수만 명의 데이터를 학습했습니다"
];

var analysisSteps = [
  "얼굴형 분석 중...",
  "눈, 코, 입 비율 측정 중...",
  "인상 특징 추출 중...",
  "상견례 점수 계산 중..."
];

var currentProgress = 0;
var progressInterval = null;

// 프로그레스 바 애니메이션
function startProgressAnimation() {
  currentProgress = 0;
  var stepIndex = 0;
  var tipIndex = 0;

  // 초기화
  $("#progress-bar").css("width", "0%");
  $("#progress-text").text("0%");
  $("#step-text").text(analysisSteps[0]);
  $("#tip-text").text(analysisTips[0]);

  progressInterval = setInterval(function () {
    currentProgress += Math.random() * 8 + 2; // 2~10씩 증가
    if (currentProgress > 95) currentProgress = 95; // 95%에서 멈춤

    $("#progress-bar").css("width", Math.round(currentProgress) + "%");
    $("#progress-text").text(Math.round(currentProgress) + "%");

    // 단계별 텍스트 변경
    if (currentProgress > 25 && stepIndex < 1) {
      stepIndex = 1;
      $("#step-text").text(analysisSteps[1]);
    } else if (currentProgress > 50 && stepIndex < 2) {
      stepIndex = 2;
      $("#step-text").text(analysisSteps[2]);
    } else if (currentProgress > 75 && stepIndex < 3) {
      stepIndex = 3;
      $("#step-text").text(analysisSteps[3]);
    }

    // 팁 변경 (30%마다)
    var newTipIndex = Math.floor(currentProgress / 30) % analysisTips.length;
    if (newTipIndex !== tipIndex) {
      tipIndex = newTipIndex;
      $("#tip-text").text(analysisTips[tipIndex]);
    }
  }, 200);
}

// 분석 완료
function completeAnalysis(run = analysisRun) {
  if (run !== analysisRun) return;
  if (progressInterval) {
    clearInterval(progressInterval);
    progressInterval = null;
  }

  // 100%로 완료
  $("#progress-bar").css("width", "100%");
  $("#progress-text").text("100%");
  $("#step-text").text("분석 완료!");

  setTimeout(function () {
    if (run !== analysisRun) return;
    $("#loading").hide();
    $("#result-area").show();
    window.SgtResultSave?.complete();

    // 결과 화면 광고 로드
    try {
      (adsbygoogle = window.adsbygoogle || []).push({});
    } catch (e) {
      console.log("AdSense error:", e);
    }
  }, 500);
}

//파일 삭제버튼
function removeUpload() {
  window.SgtResultSave?.discard();
  //페이지 새로고침
  location.reload();
}

//공유하기 버튼클릭
function fn_sendFB(sns) {
  var thisUrl = "";
  var snsTitle = "";
  var snsDesc = "";
  var thumbUrl = "";
  langType = location.pathname.split("/")[2];

  // 기본 썸네일 URL (상견례 테스트)
  var baseThumbUrl = "https://moony01.com/sanggyeonrye-test/static/img/share/";

  if (langType && langType !== "" && langType !== "ko") {
    thisUrl = loc + langType;
    thumbUrl = baseThumbUrl + "kakao-url-share.png";

    if (langType == "en") {
      snsTitle = "Meeting the In-Laws Face Test";
      snsDesc = "AI determines your face type! Free Pass vs Rejected - Which one are you?";
    } else if (langType == "ja") {
      snsTitle = "相見礼フリーパス顔テスト";
      snsDesc = "AIが判定！フリーパス相 vs 門前払い相、あなたはどっち？";
    } else if (langType == "zh") {
      snsTitle = "相亲对象面相测试";
      snsDesc = "AI判定！通行证相 vs 拒之门外相，你是哪种？";
    } else if (langType == "vi") {
      snsTitle = "Bài test tướng mặt gặp mặt gia đình";
      snsDesc = "AI đánh giá! Tướng Đỗ Ngay vs Tướng Bị Từ Chối - Bạn là loại nào?";
    } else if (langType == "id") {
      snsTitle = "Tes Wajah Pertemuan Keluarga";
      snsDesc = "AI menentukan! Tipe Lolos vs Tipe Ditolak - Kamu yang mana?";
    } else {
      // 기타 언어는 영어로 기본 처리
      snsTitle = "Meeting the In-Laws Face Test";
      snsDesc = "AI determines your face type! Free Pass vs Rejected - Which one are you?";
    }
  } else {
    thisUrl = loc;
    thumbUrl = baseThumbUrl + "kakao-url-share.png";
    snsTitle = "상견례 얼굴상 테스트";
    snsDesc = "AI가 판정! 프리패스상 vs 문전박대상, 나는 어떤 상일까?";
  }

  if (sns == "facebook") {
    var url =
      "https://www.facebook.com/sharer/sharer.php?u=" +
      encodeURIComponent(thisUrl);
    window.open(url, "shareFacebook", "width=600, height=400");
  } else if (sns == "twitter") {
    // X (formerly Twitter)
    var url =
      "https://x.com/intent/tweet?url=" +
      encodeURIComponent(thisUrl) +
      "&text=" +
      encodeURIComponent(snsTitle);
    window.open(url, "shareX", "width=600, height=400,scrollbars=yes");
  } else if (sns == "band") {
    var url =
      "https://www.band.us/plugin/share?body=" +
      encodeURIComponent(snsTitle) +
      "&route=" +
      encodeURIComponent(thisUrl);
    window.open(url, "shareBand", "width=500, height=600, resizable=yes");
  } else if (sns == "kakaotalk") {
    // 카카오톡 공유 (에러 처리 포함)
    if (typeof Kakao === "undefined" || !Kakao.isInitialized()) {
      alert("카카오 SDK가 로드되지 않았습니다. 잠시 후 다시 시도해주세요.");
      return;
    }
    try {
      Kakao.Share.sendDefault({
        objectType: "feed",
        content: {
          title: snsTitle,
          description: snsDesc,
          imageUrl: thumbUrl,
          link: {
            mobileWebUrl: thisUrl,
            webUrl: thisUrl,
          },
        },
        buttons: [
          {
            title: "테스트 하러가기",
            link: {
              mobileWebUrl: thisUrl,
              webUrl: thisUrl,
            },
          },
        ],
      });
    } catch (e) {
      console.error("카카오 공유 실패:", e);
      alert("카카오톡 공유에 실패했습니다. URL 복사를 이용해주세요.");
    }
  } else if (sns == "kakaostory") {
    // 카카오스토리 공유
    if (typeof Kakao === "undefined" || !Kakao.isInitialized()) {
      alert("카카오 SDK가 로드되지 않았습니다.");
      return;
    }
    try {
      Kakao.Story.share({
        url: thisUrl,
        text: snsTitle,
      });
    } catch (e) {
      console.error("카카오스토리 공유 실패:", e);
    }
  } else if (sns == "copyurl") {
    var tmp = document.createElement("input");
    var url = thisUrl;
    document.body.appendChild(tmp);
    tmp.value = url;
    tmp.select();
    document.execCommand("copy");
    document.body.removeChild(tmp);
    alert(getAlertMessage("urlCopied"));
  }
}

/**
 * T1.2: 결과 이미지 저장/공유 함수
 * - 모바일: Web Share API로 공유
 * - PC: 자동 다운로드
 */
async function fnSaveResultImage() {
  // 저장 버튼 찾기 (중복 클릭 방지)
  var saveBtn = document.getElementById("save-image-btn");
  var originalText = "";
  if (saveBtn) {
    originalText = saveBtn.querySelector(".save-image-text")
      ? saveBtn.querySelector(".save-image-text").textContent
      : saveBtn.textContent;
    saveBtn.disabled = true;
    if (saveBtn.querySelector(".save-image-text")) {
      saveBtn.querySelector(".save-image-text").textContent = "생성중...";
    } else {
      saveBtn.textContent = "생성중...";
    }
  }

  try {
    // 결과가 있는지 확인
    if (!currentAgency || !currentResultTitle) {
      alert(getAlertMessage("completeTestFirst"));
      return;
    }

    // T1.9: 사용자 업로드 이미지 가져오기
    var userImage = document.getElementById("face-image");
    var userImageSrc = userImage ? userImage.src : null;

    // generateResultImage 함수 호출 (imageGenerator.js)
    var imageBlob = await generateResultImage({
      agency: currentAgency,
      title: currentResultTitle,
      explain: currentResultExplain,
      celeb: currentResultCeleb,
      lang: langType || "ko",
      userImageSrc: userImageSrc, // T1.9: 사용자 이미지 전달
      predictions: currentPredictions, // T1.10: AI 예측 결과 (퍼센트 바 차트)
    });

    // 파일명 생성
    var fileName = "sanggyeonrye-result-" + currentAgency + ".png";
    var imageFile = new File([imageBlob], fileName, { type: "image/png" });

    // 모바일: Web Share API 사용
    if (navigator.canShare && navigator.canShare({ files: [imageFile] })) {
      await navigator.share({
        files: [imageFile],
        title: "상견례 얼굴상 테스트 결과",
        text: currentResultTitle,
      });
      console.log("Image shared successfully");
    } else {
      // PC: 자동 다운로드
      var downloadUrl = URL.createObjectURL(imageBlob);
      var downloadLink = document.createElement("a");
      downloadLink.href = downloadUrl;
      downloadLink.download = fileName;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
      URL.revokeObjectURL(downloadUrl);

    }
  } catch (error) {

    alert(getAlertMessage("imageFailed"));
  } finally {
    // 버튼 상태 복구
    if (saveBtn) {
      saveBtn.disabled = false;
      if (saveBtn.querySelector(".save-image-text")) {
        saveBtn.querySelector(".save-image-text").textContent = originalText;
      } else {
        saveBtn.textContent = originalText;
      }
    }
  }
}

//모달팝업창 닫기
function fnClose() {
  document.querySelector(".modal").style.display = "none";
}

// 상세 분석 모달 표시
function fnShowDetailModal() {
  if (!currentResultTitle) {
    alert(getAlertMessage("completeTestFirst"));
    return;
  }
  const modal = document.getElementById("detail-modal");
  if (modal.open) return;

  // 사용자 이미지 설정
  var faceImage = document.getElementById("face-image");
  if (faceImage && faceImage.src) {
    document.getElementById("modal-scan-image").src = faceImage.src;
  }

  // 대기 화면 표시, 결과 숨김
  document.getElementById("modal-ad-wait").style.display = "block";
  document.getElementById("modal-detail-result").style.display = "none";

  detailPreviousOverflow = document.body.style.overflow;
  modal.showModal();
  modal.scrollTop = 0;
  document.body.style.overflow = "hidden";

  // 분석 중 광고 동적 로드
  fnLoadDynamicAd('ad-analyzing-slot', '7822847481', 'auto');

  // 모달 프로그레스 애니메이션 시작
  startModalProgressAnimation();
}

// 상세 분석 모달 닫기
function fnCloseDetailModal() {
  document.getElementById("detail-modal").close();
}

let detailPreviousOverflow = "";
var modalProgressInterval = null;

// 모달 프로그레스 애니메이션 (kpopface와 동일: 20초)
function startModalProgressAnimation() {
  var totalDuration = 20; // 총 20초
  var elapsed = 0;
  var steps = document.querySelectorAll(".analysis-step");
  var stepTimes = [0, 5, 10, 15]; // 각 단계 시작 시간 (초)
  var currentStep = 0;

  // 초기화
  document.getElementById("modal-progress-fill").style.width = "0%";
  document.getElementById("modal-progress-text").textContent = "0%";
  steps.forEach(function (step) {
    step.classList.remove("active", "completed");
    step.querySelector(".step-icon").textContent = "⏳";
  });

  // 첫 번째 단계 활성화
  if (steps[0]) steps[0].classList.add("active");

  modalProgressInterval = setInterval(function () {
    elapsed++;
    var progress = Math.min((elapsed / totalDuration) * 100, 100);

    document.getElementById("modal-progress-fill").style.width = progress + "%";
    document.getElementById("modal-progress-text").textContent = Math.round(progress) + "%";

    // 단계 업데이트
    for (var i = stepTimes.length - 1; i >= 0; i--) {
      if (elapsed >= stepTimes[i] && currentStep < i + 1) {
        // 이전 단계 완료 처리
        if (currentStep > 0 && steps[currentStep - 1]) {
          steps[currentStep - 1].classList.add("completed");
          steps[currentStep - 1].classList.remove("active");
          steps[currentStep - 1].querySelector(".step-icon").textContent = "✅";
        }
        currentStep = i + 1;
        if (steps[currentStep - 1]) {
          steps[currentStep - 1].classList.add("active");
        }
        break;
      }
    }

    // 완료
    if (elapsed >= totalDuration) {
      // 마지막 단계 완료 처리
      steps.forEach(function (step) {
        step.classList.add("completed");
        step.classList.remove("active");
        step.querySelector(".step-icon").textContent = "✅";
      });

      clearInterval(modalProgressInterval);
      modalProgressInterval = null;

      showModalDetailResult();
    }
  }, 1000); // 1초마다 실행
}

// 모달 상세 결과 표시
function showModalDetailResult() {
  document.getElementById("modal-ad-wait").style.display = "none";
  document.getElementById("modal-detail-result").style.display = "block";

  // 상세 결과 광고 동적 로드
  fnLoadDynamicAd('ad-detail-slot', '3138863990', 'auto');

  // 결과 요약 설정
  document.getElementById("modal-result-title").textContent = currentResultTitle;
  document.getElementById("modal-result-hashtag").textContent = currentResultExplain;
  document.getElementById("modal-result-celeb").textContent = currentResultCeleb;

  renderRanking(document.getElementById("modal-ranking-list"));

  // 비주얼 리포트 생성
  generateVisualReport();
}

// 바 클래스 결정
function getBarClass(className) {
  if (className === "freepass" || className === "프리패스상" || className === "상견례 프리패스상") {
    return "freepass";
  } else if (className === "reject" || className === "문전박대상" || className === "상견례 문전박대상") {
    return "reject";
  }
  return className;
}

// 비주얼 리포트 생성
function generateVisualReport() {
  var reportContainer = document.getElementById("modal-visual-report");
  var resultType = currentAgency;

  var reportHtml = '<div class="visual-report">' +
    '<div class="report-title">🔍 AI 비주얼 리포트</div>';

  if (resultType === "freepass") {
    reportHtml += '<div class="report-section">' +
      '<div class="section-title">인상 분석</div>' +
      '<p class="section-text">당신은 부드럽고 호감가는 인상을 가지고 있습니다. 첫인상에서 신뢰감과 친근함을 주는 타입입니다.</p>' +
      '</div>' +
      '<div class="report-section">' +
      '<div class="section-title">특징</div>' +
      '<ul class="section-list">' +
      '<li>부드러운 눈매와 자연스러운 미소</li>' +
      '<li>균형 잡힌 이목구비</li>' +
      '<li>청순하고 깔끔한 이미지</li>' +
      '</ul>' +
      '</div>' +
      '<div class="report-section">' +
      '<div class="section-title">상견례 예상</div>' +
      '<p class="section-text">부모님께 좋은 첫인상을 줄 확률이 높습니다. 예의바르고 착해보이는 인상으로 긍정적인 평가를 받을 것입니다.</p>' +
      '</div>';
  } else {
    reportHtml += '<div class="report-section">' +
      '<div class="section-title">인상 분석</div>' +
      '<p class="section-text">당신은 개성있고 시크한 인상을 가지고 있습니다. 첫인상은 강렬하지만 알고 보면 매력이 넘치는 타입입니다.</p>' +
      '</div>' +
      '<div class="report-section">' +
      '<div class="section-title">특징</div>' +
      '<ul class="section-list">' +
      '<li>또렷하고 강렬한 눈매</li>' +
      '<li>개성있는 이목구비</li>' +
      '<li>시크하고 세련된 이미지</li>' +
      '</ul>' +
      '</div>' +
      '<div class="report-section">' +
      '<div class="section-title">상견례 예상</div>' +
      '<p class="section-text">첫인상은 다소 쎄보일 수 있지만, 대화를 나누다 보면 숨은 매력이 드러납니다. 진정성 있는 태도가 중요합니다.</p>' +
      '</div>';
  }

  reportHtml += '</div>';
  reportContainer.innerHTML = reportHtml;
}

//앱 다운로드 페이지 이동
function fnAppDownloadPage(app) {
  if (app == "android") {
    var url =
      "https://play.google.com/store/apps/details?id=com.mhhan01.kpopface";
    window.open(url);
  } else if (app == "a2hs") {
    if (deferredPrompt !== undefined) {
      // The user has had a postive interaction with our app and Chrome
      // has tried to prompt previously, so let's show the prompt.
      deferredPrompt.prompt();

      // Follow what the user has done with the prompt.
      deferredPrompt.userChoice.then(function (choiceResult) {
        console.log(choiceResult.outcome);

        if (choiceResult.outcome == "dismissed") {
          console.log("User cancelled home screen install");
        } else {
          console.log("User added to home screen");
        }

        // We no longer need the prompt.  Clear it up.
        deferredPrompt = null;
      });
    }
  }
}
/* ******************************************************************************************
 * FUNCTION
 ****************************************************************************************** */
// 업로드 시점의 성별로 모델과 결과 문구를 함께 선택한다.
async function init(isMale) {
  tmURL = isMale ? urlMale : urlFemale;
  model = await tmImage.load(tmURL + "model.json", tmURL + "metadata.json");
}

function renderCelebrities(celeb) {
  const [label, names] = celeb.split(": ");
  document.getElementById("result-artists-title").textContent = label;
  const list = document.getElementById("result-artists-list");
  list.replaceChildren();
  for (const name of names.split(/, |、/)) {
    const item = document.createElement("li");
    item.className = "result-artist-chip";
    item.textContent = name;
    list.appendChild(item);
  }
}

function renderRanking(list) {
  list.replaceChildren();
  for (const { agency, percent } of currentPredictions) {
    const item = document.createElement("div");
    item.className = "agency-rank-item";
    const label = document.createElement("span");
    label.className = "agency-rank-label";
    label.textContent = getLabelText(agency);
    const track = document.createElement("div");
    track.className = "agency-rank-bar-container";
    track.setAttribute("aria-hidden", "true");
    const bar = document.createElement("div");
    bar.className = "agency-rank-bar " + agency;
    bar.style.width = percent + "%";
    track.appendChild(bar);
    const value = document.createElement("span");
    value.className = "agency-rank-percent";
    value.textContent = percent + "%";
    item.append(label, track, value);
    list.appendChild(item);
  }
}

async function predict(isMale, run = analysisRun) {
  const prediction = await model.predict(document.getElementById("face-image"), false);
  if (run !== analysisRun) return;
  prediction.sort((a, b) => b.probability - a.probability);
  currentPredictions = prediction.map(({ className, probability }) => ({
    agency: getBarClass(className),
    percent: Math.round(probability * 100),
  }));
  renderSgtResult(isMale);
}

let resultGender;
function renderSgtResult(isMale) {
  resultGender = isMale;
  showSgtDetails(true);
  const top = currentPredictions[0];
  const messages = getResultMessages(top.agency, isMale);
  currentAgency = top.agency;
  currentResultTitle = messages.title;
  currentResultExplain = messages.explain;
  currentResultCeleb = messages.celeb;

  for (const [id, value] of [["result-title", currentResultTitle], ["result-percent", top.percent + "%"]]) {
    const element = document.getElementById(id);
    element.textContent = value;
    element.classList.remove("freepass", "reject");
    element.classList.add(currentAgency);
  }
  document.getElementById("result-explain").textContent = currentResultExplain;
  renderCelebrities(currentResultCeleb);
  renderRanking(document.getElementById("agency-ranking-list"));
}

// Called only for a same-tab login round trip. No photo, model input or generated text.
function snapshotSgtResult() {
  if (!currentResultTitle || !currentPredictions.length || document.getElementById("result-area").style.display === "none") return null;
  return {
    scores: ["freepass", "reject"].map(type => currentPredictions.find(p => p.agency === type)?.percent),
    first: currentAgency,
    male: resultGender,
  };
}

function restoreSgtResult(saved) {
  const types = ["freepass", "reject"];
  if (!Array.isArray(saved?.scores) || saved.scores.length !== 2 ||
      !saved.scores.every(n => Number.isInteger(n) && n >= 0 && n <= 100) ||
      !types.includes(saved.first) || typeof saved.male !== "boolean") return false;

  currentPredictions = types.map((agency, i) => ({ agency, percent: saved.scores[i] }));
  if (saved.first === "reject") currentPredictions.reverse();
  document.getElementById("gender").checked = saved.male;
  renderSgtResult(saved.male);
  document.querySelector(".image-upload-wrap").style.display = "none";
  document.querySelector(".file-upload-content").style.display = "block";
  document.getElementById("loading").style.display = "none";
  document.getElementById("result-area").style.display = "block";
  // The original photo is never carried through login. Ignore legacy dialog hints.
  document.querySelector(".result-image-wrap").style.display = "none";
  return true;
}

function showSgtDetails(visible) {
  for (const selector of [".result-image-wrap", ".result-agency-ranking"]) {
    document.querySelector(selector).style.display = visible ? "" : "none";
  }
  for (const id of ["result-percent", "result-explain", "result-artists"]) {
    document.getElementById(id).style.display = visible ? "" : "none";
  }
}

function clearSgtResult() {
  ++analysisRun;
  clearInterval(progressInterval);
  progressInterval = null;
  currentPredictions = [];
  resultGender = undefined;
  currentAgency = currentResultTitle = currentResultExplain = currentResultCeleb = "";
  for (const id of ["result-title", "result-percent", "result-explain", "result-artists-title"]) {
    document.getElementById(id).textContent = "";
  }
  document.getElementById("result-artists-list").replaceChildren();
  document.getElementById("agency-ranking-list").replaceChildren();
  document.getElementById("face-image").removeAttribute("src");
  document.getElementById("analyzing-image").removeAttribute("src");
  document.querySelector(".file-upload-input").value = "";
  document.querySelector(".image-upload-wrap").style.display = "";
  document.querySelector(".file-upload-content").style.display = "none";
  document.getElementById("loading").style.display = "none";
  document.getElementById("result-area").style.display = "none";
}

function restoreSgtSummary(saved) {
  if (!["freepass", "reject"].includes(saved?.resultType) ||
      saved.displayName !== getResultMessages(saved.resultType, false).title) return false;
  clearSgtResult();
  currentAgency = saved.resultType;
  currentResultTitle = saved.displayName;
  const title = document.getElementById("result-title");
  title.textContent = currentResultTitle;
  title.classList.remove("freepass", "reject");
  title.classList.add(currentAgency);
  showSgtDetails(false);
  document.querySelector(".image-upload-wrap").style.display = "none";
  document.querySelector(".file-upload-content").style.display = "block";
  document.getElementById("result-area").style.display = "block";
  return true;
}
