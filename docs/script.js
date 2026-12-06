const data = window.PORTFOLIO_DATA || { categories: [] };
const cursorLight = document.querySelector(".cursor-light");
const homeView = document.querySelector("[data-home-view]");
const categoryView = document.querySelector("[data-category-view]");
const heroShell = document.querySelector("[data-hero-shell]");
const heroCarousel = document.querySelector("[data-hero-carousel]");
const heroPrevBtn = document.querySelector("[data-hero-prev]");
const heroNextBtn = document.querySelector("[data-hero-next]");
const heroCounterEl = document.querySelector("[data-hero-counter]");
const heroTitleEl = document.querySelector("[data-hero-title]");
const heroDotsEl = document.querySelector("[data-hero-dots]");
const categoryTabs = document.querySelector("[data-category-tabs]");
const worksGallery = document.querySelector("[data-works-gallery]");
const categoryTitle = document.querySelector("[data-category-title]");
const categorySubtitle = document.querySelector("[data-category-subtitle]");
const mediaDialog = document.querySelector("[data-media-dialog]");
const mediaContent = document.querySelector("[data-media-content]");
const zoomLightbox = document.querySelector("[data-zoom-lightbox]");
const zoomImg = document.querySelector("[data-zoom-img]");
const zoomCloseBtn = document.querySelector("[data-zoom-close]");
const copyToast = document.querySelector("[data-copy-toast]");

const categories = data.categories || [];
const categoryById = new Map(categories.map(category => [category.id, category]));
const mobileMediaQuery = window.matchMedia("(max-width: 760px)");
const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const isMobileOrTouch = () => mobileMediaQuery.matches || !finePointerQuery.matches;
const prefersReducedMotion = () => reducedMotionQuery.matches;

/* Apple WWDC fluid physics helpers (apple-design-motion §6 & §9) */
function projectMomentum(velocityPxPerSec, decel = 0.992) {
  return (velocityPxPerSec / 1000) * decel / (1 - decel);
}

function rubberband(offset, dimension, constant = 0.55) {
  return (offset * dimension * constant) / (dimension + constant * Math.abs(offset));
}

let activeCategoryId = "all";
let currentModalCategory = null;
let currentModalItems = [];
let currentModalIndex = -1;

let heroTimer = 0;
let heroIndex = 0;
let heroRenderToken = 0;
let heroPaused = false;
let heroMode = mobileMediaQuery.matches ? "mobile" : "desktop";
let toastTimer = 0;

const HERO_INTERVAL_MS = 3800;

const lazyVideoObserver = "IntersectionObserver" in window
  ? new IntersectionObserver(entries => {
      entries.forEach(entry => {
        const video = entry.target;
        if (!entry.isIntersecting) return;
        if (video.dataset.src && !video.src) {
          video.src = video.dataset.src;
          video.load();
        }
        video.play().catch(() => {});
        lazyVideoObserver.unobserve(video);
      });
    }, { rootMargin: "320px 0px", threshold: 0.01 })
  : null;

function clamp(value, min = 0, max = 1) {
  return Math.min(Math.max(value, min), max);
}

function showToast(message) {
  if (!copyToast) return;
  copyToast.textContent = message;
  copyToast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    copyToast.hidden = true;
  }, 2200);
}

function mediaElement(item, className = "") {
  const isDialog = className.includes("dialog-media");
  const isMobile = mobileMediaQuery.matches;

  if (item.type === "video") {
    const video = document.createElement("video");
    video.className = className;
    const posterSrc = isDialog ? item.poster : (item.posterThumb || item.poster);
    if (posterSrc) video.poster = posterSrc;
    if (isDialog) {
      video.src = item.src;
    } else if (!isMobileOrTouch()) {
      // On desktop, lazy-stream preview videos in viewport; on mobile keep crisp poster to save bandwidth & CPU
      video.dataset.src = item.src;
    }
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.autoplay = false;
    video.preload = isDialog ? "metadata" : "none";
    return video;
  }

  const image = document.createElement("img");
  image.className = className;
  const preferredSrc = isDialog
    ? (isMobile ? (item.thumb || item.src) : item.src)
    : (isMobile && item.mobileSrc ? item.mobileSrc : (item.thumb || item.src));
  image.src = withMediaVer(preferredSrc);
  image.alt = item.title || item.categoryTitle || "设计作品";
  image.loading = isDialog ? "eager" : "lazy";
  image.decoding = "async";
  if (item.width && item.height && !(isMobile && item.mobileSrc)) {
    image.width = item.width;
    image.height = item.height;
  }
  image.addEventListener("load", () => {
    image.classList.toggle("is-landscape", image.naturalWidth >= image.naturalHeight);
    image.classList.toggle("is-portrait", image.naturalWidth < image.naturalHeight);
  }, { once: true });
  return image;
}

function allWorksCategory() {
  return {
    id: "all",
    title: "全部作品",
    subtitle: "商业活动 KV / Amazon 电商全套 / 品牌视觉 / 品牌延展与综合探索",
    motion: "all",
    items: categories.flatMap(category =>
      category.items.map(item => ({
        ...item,
        categoryTitle: item.subTag || category.title
      }))
    )
  };
}

function workDisplayTitle(item) {
  return String(item.title || item.categoryTitle || "设计作品").trim();
}

/* ==================== CRISP 4K HERO SHOWREEL (PC & MOBILE ADAPTIVE) ==================== */
function getActiveHeroSlides() {
  if (mobileMediaQuery.matches && Array.isArray(data.mobileHeroSlides) && data.mobileHeroSlides.length) {
    return data.mobileHeroSlides;
  }
  return data.heroSlides || [];
}

const MEDIA_CACHE_VER = "27";
function withMediaVer(src) {
  if (!src || src.includes("?")) return src;
  return `${src}?v=${MEDIA_CACHE_VER}`;
}

function preloadHeroNeighbors(slides, index) {
  if (!slides.length) return;
  const offsets = mobileMediaQuery.matches ? [1] : [1, 2];
  offsets.forEach(offset => {
    const slide = slides[(index + offset) % slides.length];
    if (!slide) return;
    const pre = new Image();
    pre.decoding = "async";
    pre.src = withMediaVer(slide.src);
  });
}

function updateHeroHud(slides, index) {
  const total = slides.length;
  const slide = slides[index];
  if (heroCounterEl && total) {
    heroCounterEl.textContent = `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
  }
  if (heroTitleEl && slide) {
    heroTitleEl.textContent = slide.title || "";
  }
  if (heroDotsEl) {
    heroDotsEl.querySelectorAll(".hero-dot").forEach((dot, dotIdx) => {
      const active = dotIdx === index;
      dot.classList.toggle("is-active", active);
      dot.setAttribute("aria-current", active ? "true" : "false");
    });
  }
}

function buildHeroDots(slides) {
  if (!heroDotsEl) return;
  heroDotsEl.innerHTML = "";
  slides.forEach((slide, idx) => {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = "hero-dot";
    dot.setAttribute("aria-label", `查看第 ${idx + 1} 张：${slide.title}`);
    dot.addEventListener("click", event => {
      event.stopPropagation();
      const dir = idx === heroIndex ? 0 : (idx > heroIndex ? 1 : -1);
      renderHeroAt(idx, 0, dir);
      restartHeroTimer();
    });
    heroDotsEl.appendChild(dot);
  });
}

let suppressHeroClickUntil = 0;

function renderHeroAt(targetIndex, failedCount = 0, direction = 0) {
  const slides = getActiveHeroSlides();
  if (!heroCarousel || !slides.length) return;

  const normalized = ((targetIndex % slides.length) + slides.length) % slides.length;
  heroIndex = normalized;

  const renderToken = ++heroRenderToken;
  const slide = slides[normalized];
  updateHeroHud(slides, normalized);

  const button = document.createElement("button");
  const dirClass = prefersReducedMotion()
    ? ""
    : (direction > 0 ? " is-dir-next" : direction < 0 ? " is-dir-prev" : "");
  button.className = `hero-work${dirClass}`;
  button.type = "button";
  button.dataset.category = slide.category;
  if (slide.bg) button.style.background = slide.bg;

  const media = document.createElement("img");
  const fitClass = slide.fit === "contain" ? " is-contain" : "";
  media.className = `hero-media ${mobileMediaQuery.matches ? "is-portrait" : "is-landscape"}${fitClass}`;
  media.src = withMediaVer(slide.src);
  media.alt = slide.title;
  media.loading = "eager";
  media.decoding = "async";
  media.draggable = false;
  if ("fetchPriority" in media) media.fetchPriority = "high";

  button.setAttribute("aria-label", `查看${slide.title}`);
  button.appendChild(media);
  button.addEventListener("click", event => {
    if (performance.now() < suppressHeroClickUntil) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    showCategory(slide.category);
  });

  const commit = () => {
    if (renderToken !== heroRenderToken) return;
    heroCarousel.replaceChildren(button);
    // Defer neighbor preload until after active hero slide paints cleanly
    const defer = window.requestIdleCallback || (fn => window.setTimeout(fn, 280));
    defer(() => {
      if (renderToken === heroRenderToken) preloadHeroNeighbors(slides, normalized);
    });
  };

  if (media.complete && media.naturalWidth > 0) {
    commit();
  } else {
    media.addEventListener("load", commit, { once: true });
    media.addEventListener("error", () => {
      if (renderToken === heroRenderToken && failedCount < Math.min(slides.length - 1, 3)) {
        renderHeroAt(normalized + 1, failedCount + 1, direction);
      }
    }, { once: true });
  }
}

function stepHero(delta) {
  renderHeroAt(heroIndex + delta, 0, delta >= 0 ? 1 : -1);
  restartHeroTimer();
}

function restartHeroTimer() {
  window.clearInterval(heroTimer);
  if (prefersReducedMotion()) return;
  heroTimer = window.setInterval(() => {
    if (document.hidden || homeView?.hidden || heroPaused || prefersReducedMotion()) return;
    renderHeroAt(heroIndex + 1, 0, 1);
  }, HERO_INTERVAL_MS);
}

function setupHeroCarousel() {
  const slides = getActiveHeroSlides();
  if (!slides.length) return;

  buildHeroDots(slides);
  renderHeroAt(0);
  restartHeroTimer();

  heroPrevBtn?.addEventListener("click", event => {
    event.stopPropagation();
    stepHero(-1);
  });

  heroNextBtn?.addEventListener("click", event => {
    event.stopPropagation();
    stepHero(1);
  });

  heroShell?.addEventListener("mouseenter", () => {
    heroPaused = true;
  });

  heroShell?.addEventListener("mouseleave", () => {
    heroPaused = false;
  });

  // 1:1 Pointer Events interactive drag with hysteresis, velocity projection & rubber-banding (apple-design-motion §2-§6, §9)
  let dragState = null;

  const resetHeroDrag = (snapBack = false) => {
    if (!dragState) return;
    const { el } = dragState;
    dragState = null;
    heroPaused = false;
    if (el) {
      el.classList.remove("is-dragging");
      if (snapBack && !prefersReducedMotion()) {
        el.classList.add("is-snap-back");
        el.style.transform = "translate3d(0, 0, 0)";
        window.setTimeout(() => {
          el.classList.remove("is-snap-back");
          el.style.transform = "";
        }, 290);
      } else {
        el.style.transform = "";
      }
    }
  };

  heroCarousel?.addEventListener("pointerdown", event => {
    if (event.button && event.button !== 0) return;
    const activeEl = heroCarousel.querySelector(".hero-work");
    if (!activeEl) return;
    heroPaused = true;
    dragState = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      locked: false,
      cancelled: false,
      samples: [{ x: event.clientX, t: performance.now() }],
      width: heroCarousel.clientWidth || 360,
      el: activeEl
    };
  });

  heroCarousel?.addEventListener("pointermove", event => {
    if (!dragState || event.pointerId !== dragState.pointerId || dragState.cancelled) return;
    const dx = event.clientX - dragState.startX;
    const dy = event.clientY - dragState.startY;

    if (!dragState.locked) {
      if (Math.hypot(dx, dy) < 10) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        dragState.cancelled = true;
        heroPaused = false;
        return;
      }
      dragState.locked = true;
      dragState.el.classList.remove("is-snap-back");
      dragState.el.classList.add("is-dragging");
      try {
        heroCarousel.setPointerCapture(event.pointerId);
      } catch (_) {}
    }

    const now = performance.now();
    dragState.lastX = event.clientX;
    dragState.samples.push({ x: event.clientX, t: now });
    while (dragState.samples.length > 5 && now - dragState.samples[0].t > 90) {
      dragState.samples.shift();
    }

    // Soft rubberband progression so drag feels fluid and physical
    const dampedX = rubberband(dx, dragState.width * 0.85, 0.72);
    dragState.el.style.transform = `translate3d(${dampedX.toFixed(1)}px, 0, 0)`;
  });

  const finishHeroDrag = event => {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    if (!dragState.locked) {
      dragState = null;
      heroPaused = false;
      return;
    }

    suppressHeroClickUntil = performance.now() + 320;
    const dx = dragState.lastX - dragState.startX;
    const first = dragState.samples[0];
    const last = dragState.samples[dragState.samples.length - 1];
    const dt = Math.max(last.t - first.t, 16);
    const vx = ((last.x - first.x) / dt) * 1000;
    const projected = dx + projectMomentum(vx, 0.992);

    if (projected < -56) {
      resetHeroDrag(false);
      stepHero(1);
    } else if (projected > 56) {
      resetHeroDrag(false);
      stepHero(-1);
    } else {
      resetHeroDrag(true);
      restartHeroTimer();
    }
  };

  heroCarousel?.addEventListener("pointerup", finishHeroDrag);
  heroCarousel?.addEventListener("pointercancel", finishHeroDrag);

  if (reducedMotionQuery.addEventListener) {
    reducedMotionQuery.addEventListener("change", () => restartHeroTimer());
  }

  // Switch between desktop 4K wide KV and mobile portrait KV on viewport change
  const handleViewportChange = () => {
    const nextMode = mobileMediaQuery.matches ? "mobile" : "desktop";
    if (nextMode === heroMode) return;
    heroMode = nextMode;
    const nextSlides = getActiveHeroSlides();
    buildHeroDots(nextSlides);
    renderHeroAt(0);
    restartHeroTimer();
    if (categoryView && !categoryView.hidden) {
      const activeCat = activeCategoryId === "all" ? allWorksCategory() : categoryById.get(activeCategoryId);
      if (activeCat) renderWorks(activeCat);
    }
  };

  if (mobileMediaQuery.addEventListener) {
    mobileMediaQuery.addEventListener("change", handleViewportChange);
  } else if (mobileMediaQuery.addListener) {
    mobileMediaQuery.addListener(handleViewportChange);
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !homeView?.hidden) {
      restartHeroTimer();
    }
  });
}

/* ==================== WORKS GALLERY & TABS ==================== */
function renderCategoryTabs() {
  if (!categoryTabs) return;

  categoryTabs.innerHTML = "";
  const allButton = document.createElement("button");
  allButton.type = "button";
  allButton.textContent = "全部作品";
  allButton.dataset.category = "all";
  allButton.classList.toggle("is-active", activeCategoryId === "all");
  allButton.addEventListener("click", () => showCategory("all"));
  categoryTabs.appendChild(allButton);

  categories.forEach(category => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = category.title;
    button.dataset.category = category.id;
    button.classList.toggle("is-active", category.id === activeCategoryId);
    button.addEventListener("click", () => showCategory(category.id));
    categoryTabs.appendChild(button);
  });

  const activeTab = categoryTabs.querySelector(".is-active");
  if (activeTab) {
    requestAnimationFrame(() => {
      activeTab.scrollIntoView({ behavior: "auto", inline: "nearest", block: "nearest" });
    });
  }
}

function aspectBucket(aspect) {
  if (aspect === "ultra-wide") return "full";
  if (aspect === "wide" || aspect === "feature") return "half";
  return "third";
}

function computeRowSpans(entries) {
  const spans = new Array(entries.length).fill(2);
  let i = 0;
  while (i < entries.length) {
    const bucket = aspectBucket(entries[i].item.aspect);
    let j = i;
    while (j < entries.length && aspectBucket(entries[j].item.aspect) === bucket) j++;
    const count = j - i;

    if (bucket === "full") {
      for (let k = i; k < j; k++) spans[k] = 6;
    } else if (bucket === "half") {
      if (count % 2 === 1) {
        spans[i] = 6;
        for (let k = i + 1; k < j; k++) spans[k] = 3;
      } else {
        for (let k = i; k < j; k++) spans[k] = 3;
      }
    } else {
      // Third-based grid (square / portrait / standard): always fill every row cleanly to 6 columns
      if (count === 1) {
        spans[i] = 6;
      } else if (count === 2) {
        spans[i] = 3;
        spans[i + 1] = 3;
      } else if (count === 4) {
        for (let k = i; k < j; k++) spans[k] = 3;
      } else if (count % 3 === 0) {
        for (let k = i; k < j; k++) spans[k] = 2;
      } else if (count % 3 === 2) {
        for (let k = i; k < j - 2; k++) spans[k] = 2;
        spans[j - 2] = 3;
        spans[j - 1] = 3;
      } else {
        // count % 3 === 1 (e.g. 7, 10): fill full 3-col rows, then finish with neat 2x2
        for (let k = i; k < j - 4; k++) spans[k] = 2;
        for (let k = j - 4; k < j; k++) spans[k] = 3;
      }
    }
    i = j;
  }
  return spans;
}

function createWorkCard(item, index, category, spanCols = 2) {
  const button = document.createElement("button");
  const aspectClass = item.aspect ? `is-${item.aspect}` : "is-standard";
  const mobArtClass = mobileMediaQuery.matches && item.mobileSrc ? " has-mobile-art" : "";
  button.className = `work-item work-${item.type} ${aspectClass} span-${spanCols}${mobArtClass}`;
  button.type = "button";
  button.style.setProperty("--i", Math.min(index, 8));
  button.dataset.motion = item.motion || category.motion || "all";

  const frame = document.createElement("span");
  frame.className = "work-media-frame";
  frame.appendChild(mediaElement(item, "work-media"));

  const meta = document.createElement("span");
  meta.className = "work-card-meta";
  const titleEl = document.createElement("span");
  titleEl.className = "work-card-title";
  titleEl.textContent = workDisplayTitle(item);
  const tagEl = document.createElement("span");
  tagEl.className = "work-card-tag";
  tagEl.textContent = item.subTag || item.categoryTitle || category.title;
  meta.append(titleEl, tagEl);

  button.setAttribute("aria-label", `${workDisplayTitle(item)} - ${item.subTag || item.categoryTitle || category.title}`);
  button.append(frame, meta);
  button.addEventListener("click", () => openMediaAt(category, index));

  const video = button.querySelector("video");
  if (video && video.dataset.src) {
    if (lazyVideoObserver) {
      lazyVideoObserver.observe(video);
    } else if (!video.src) {
      video.src = video.dataset.src;
      video.play().catch(() => {});
    }
  }

  return button;
}

function isMobileFullCard(item) {
  return (
    item.type === "video" ||
    item.aspect === "wide" ||
    item.aspect === "feature" ||
    item.aspect === "ultra-wide" ||
    Boolean(item.mobileSrc)
  );
}

function computeMobileFullFlags(entries) {
  const flags = entries.map(({ item }) => isMobileFullCard(item));
  let i = 0;
  while (i < entries.length) {
    if (flags[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < entries.length && !flags[j]) j++;
    // If a contiguous run of compact cards has odd count (e.g. 1, 3, 5), promote the first card to full-width lead so every mobile row stays 100% filled
    if ((j - i) % 2 === 1) {
      flags[i] = true;
    }
    i = j;
  }
  return flags;
}

function renderGridEntries(grid, entries, category) {
  const spans = computeRowSpans(entries);
  const mobFulls = computeMobileFullFlags(entries);
  entries.forEach(({ item, index }, idx) => {
    const card = createWorkCard(item, index, category, spans[idx]);
    if (mobFulls[idx]) card.classList.add("mob-full");
    grid.appendChild(card);
  });
}

function renderWorks(category) {
  if (!worksGallery) return;

  worksGallery.className = `works-gallery motion-${category.motion}`;
  worksGallery.innerHTML = "";

  const isAll = category.id === "all";
  const shouldGroup = isAll || category.items.some(item => Boolean(item.group));

  if (shouldGroup) {
    const groups = [];
    const groupMap = new Map();
    category.items.forEach((item, index) => {
      const name = isAll ? (categoryById.get(item.category)?.title || item.categoryTitle || "作品") : (item.group || category.title);
      if (!groupMap.has(name)) {
        const entry = { name, entries: [] };
        groupMap.set(name, entry);
        groups.push(entry);
      }
      groupMap.get(name).entries.push({ item, index });
    });

    groups.forEach((group, groupIdx) => {
      const section = document.createElement("section");
      section.className = "gallery-group";

      const head = document.createElement("header");
      head.className = "gallery-group-head";

      const titleWrap = document.createElement("div");
      titleWrap.className = "gallery-group-title-wrap";
      const idxEl = document.createElement("span");
      idxEl.className = "gallery-group-index";
      idxEl.textContent = String(groupIdx + 1).padStart(2, "0");
      const h2 = document.createElement("h2");
      h2.textContent = group.name;
      titleWrap.append(idxEl, h2);

      head.append(titleWrap);

      const grid = document.createElement("div");
      grid.className = "works-grid";
      renderGridEntries(grid, group.entries, category);

      section.append(head, grid);
      worksGallery.appendChild(section);
    });
  } else {
    const grid = document.createElement("div");
    grid.className = "works-grid";
    const entries = category.items.map((item, index) => ({ item, index }));
    renderGridEntries(grid, entries, category);
    worksGallery.appendChild(grid);
  }

  requestAnimationFrame(() => {
    worksGallery.querySelectorAll(".work-item").forEach(item => item.classList.add("is-visible"));
  });
}

function showCategory(categoryId, { updateHistory = true } = {}) {
  const category = categoryId === "all" ? allWorksCategory() : categoryById.get(categoryId) || allWorksCategory();
  if (!category) return;

  activeCategoryId = category.id;
  document.body.classList.add("is-category");
  homeView.hidden = true;
  categoryView.hidden = false;
  categoryTitle.textContent = category.title;
  if (categorySubtitle) {
    categorySubtitle.textContent = category.subtitle || "";
  }
  renderCategoryTabs();
  renderWorks(category);

  const nextHash = `#works/${category.id}`;
  if (updateHistory && window.location.hash !== nextHash) {
    window.history.pushState(null, "", nextHash);
  }
  window.scrollTo({ top: 0, behavior: "auto" });
}

function showHome(targetAnchor = "#top", { updateHistory = true } = {}) {
  const wasCategory = !homeView || homeView.hidden;
  document.body.classList.remove("is-category");
  categoryView.hidden = true;
  homeView.hidden = false;

  const cleanAnchor = targetAnchor && targetAnchor.startsWith("#") ? targetAnchor : "#top";
  if (updateHistory && window.location.hash !== cleanAnchor) {
    window.history.pushState(null, "", cleanAnchor);
  }

  requestAnimationFrame(() => {
    updateScrollTextReveal();
    if (cleanAnchor === "#top") {
      window.scrollTo({ top: 0, behavior: wasCategory ? "auto" : "smooth" });
    } else {
      const targetEl = document.querySelector(cleanAnchor);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: wasCategory ? "auto" : "smooth", block: "start" });
      }
    }
  });
}

/* ==================== PURE-VISUAL COLLAGE BOARD DIALOG ==================== */
function openZoom(src, alt = "") {
  if (!zoomLightbox || !zoomImg) return;
  zoomImg.src = src;
  zoomImg.alt = alt;
  if (!zoomLightbox.open) zoomLightbox.showModal();
}

function closeZoom() {
  if (zoomLightbox?.open) zoomLightbox.close();
}

function boardSignature(item) {
  if (!item?.board) return item?.id || "";
  return item.board.flat().map(img => img.src).join("|");
}

function modalHeadingText(item) {
  const raw = workDisplayTitle(item);
  if (item.board) {
    return raw.split(" · ")[0];
  }
  return raw;
}

function renderModalContent() {
  if (!mediaDialog || !mediaContent || !currentModalCategory || currentModalIndex < 0) return;
  const item = currentModalItems[currentModalIndex];
  if (!item) return;

  mediaContent.innerHTML = "";
  const shell = document.createElement("article");
  shell.className = "media-shell";

  const topbar = document.createElement("header");
  topbar.className = "media-topbar";

  const grabber = document.createElement("span");
  grabber.className = "media-grabber";
  grabber.setAttribute("aria-hidden", "true");
  topbar.appendChild(grabber);

  // Mobile pull-down-to-dismiss sheet gesture on topbar (modality.md & apple-design-motion §7)
  let sheetDrag = null;
  topbar.addEventListener("pointerdown", event => {
    if (!mobileMediaQuery.matches || event.target.closest("button, a")) return;
    sheetDrag = {
      pointerId: event.pointerId,
      startY: event.clientY,
      lastY: event.clientY,
      samples: [{ y: event.clientY, t: performance.now() }],
      active: false
    };
  });
  topbar.addEventListener("pointermove", event => {
    if (!sheetDrag || event.pointerId !== sheetDrag.pointerId) return;
    const dy = event.clientY - sheetDrag.startY;
    if (!sheetDrag.active) {
      if (Math.abs(dy) < 8) return;
      sheetDrag.active = true;
      mediaDialog.classList.remove("is-snap-back", "is-dismissing");
      mediaDialog.classList.add("is-dragging");
      try { topbar.setPointerCapture(event.pointerId); } catch (_) {}
    }
    const now = performance.now();
    sheetDrag.lastY = event.clientY;
    sheetDrag.samples.push({ y: event.clientY, t: now });
    while (sheetDrag.samples.length > 5 && now - sheetDrag.samples[0].t > 90) {
      sheetDrag.samples.shift();
    }
    const offset = dy >= 0 ? dy : rubberband(dy, 220, 0.35);
    const opacity = dy > 0 ? Math.max(0.55, 1 - dy / 520) : 1;
    mediaDialog.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
    mediaDialog.style.opacity = opacity.toFixed(3);
  });
  const endSheetDrag = event => {
    if (!sheetDrag || event.pointerId !== sheetDrag.pointerId) return;
    const wasActive = sheetDrag.active;
    const dy = sheetDrag.lastY - sheetDrag.startY;
    const first = sheetDrag.samples[0];
    const last = sheetDrag.samples[sheetDrag.samples.length - 1];
    const dt = Math.max(last.t - first.t, 16);
    const vy = ((last.y - first.y) / dt) * 1000;
    sheetDrag = null;
    if (!wasActive) return;

    mediaDialog.classList.remove("is-dragging");
    const projectedY = dy + projectMomentum(vy, 0.992);
    if (dy > 0 && projectedY > 95) {
      mediaDialog.classList.add("is-dismissing");
      mediaDialog.style.transform = "translate3d(0, 42vh, 0)";
      mediaDialog.style.opacity = "0";
      window.setTimeout(() => {
        mediaDialog.classList.remove("is-dismissing");
        mediaDialog.style.transform = "";
        mediaDialog.style.opacity = "";
        closeMedia();
      }, 200);
    } else {
      mediaDialog.classList.add("is-snap-back");
      mediaDialog.style.transform = "translate3d(0, 0, 0)";
      mediaDialog.style.opacity = "1";
      window.setTimeout(() => {
        mediaDialog.classList.remove("is-snap-back");
        mediaDialog.style.transform = "";
        mediaDialog.style.opacity = "";
      }, 280);
    }
  };
  topbar.addEventListener("pointerup", endSheetDrag);
  topbar.addEventListener("pointercancel", endSheetDrag);

  const left = document.createElement("div");
  left.className = "media-topbar-left";

  const heading = document.createElement("h2");
  heading.textContent = modalHeadingText(item);
  left.appendChild(heading);

  const countSpan = document.createElement("span");
  countSpan.className = "media-topbar-count";
  countSpan.textContent = `${String(currentModalIndex + 1).padStart(2, "0")} / ${String(currentModalItems.length).padStart(2, "0")}`;
  left.appendChild(countSpan);

  const right = document.createElement("div");
  right.className = "media-topbar-right";

  if (item.link) {
    const liveLink = document.createElement("a");
    liveLink.className = "media-external-cta";
    liveLink.href = item.link;
    liveLink.target = "_blank";
    liveLink.rel = "noopener noreferrer";
    liveLink.textContent = "在线体验 ↗";
    right.appendChild(liveLink);
  }

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "media-icon-btn";
  prevBtn.setAttribute("aria-label", "上一组作品");
  prevBtn.textContent = "←";
  prevBtn.disabled = currentModalIndex <= 0;
  prevBtn.addEventListener("click", () => navigateModal(-1));

  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "media-icon-btn";
  nextBtn.setAttribute("aria-label", "下一组作品");
  nextBtn.textContent = "→";
  nextBtn.disabled = currentModalIndex >= currentModalItems.length - 1;
  nextBtn.addEventListener("click", () => navigateModal(1));

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "media-icon-btn is-close";
  closeBtn.setAttribute("aria-label", "关闭作品");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", closeMedia);

  right.append(prevBtn, nextBtn, closeBtn);
  topbar.append(left, right);

  const canvas = document.createElement("div");

  if (item.type === "video") {
    canvas.className = "media-canvas is-video-canvas";
    const video = mediaElement(item, "dialog-media is-video-media");
    video.controls = true;
    video.muted = false;
    video.loop = false;
    video.autoplay = true;
    canvas.appendChild(video);
    shell.append(topbar, canvas);
    mediaContent.appendChild(shell);
    video.play().catch(() => {
      video.muted = true;
      video.play().catch(() => {});
    });
    return;
  }

  if (Array.isArray(item.board) && item.board.length) {
    canvas.className = "media-canvas";
    const stack = document.createElement("div");
    stack.className = "board-stack";
    const useMobileThumb = mobileMediaQuery.matches;

    item.board.forEach((row, rowIdx) => {
      const rowEl = document.createElement("div");
      const isSinglePortrait = row.length === 1 && row[0].ratio < 1;
      rowEl.className = `board-row${row.length >= 3 ? " is-dense-row" : ""}${isSinglePortrait ? " is-single-portrait" : ""}`;

      row.forEach(tileData => {
        const tileBtn = document.createElement("button");
        tileBtn.type = "button";
        tileBtn.className = "board-tile";
        tileBtn.style.flex = `${tileData.ratio} 1 0%`;
        tileBtn.style.aspectRatio = `${tileData.width} / ${tileData.height}`;
        tileBtn.setAttribute("aria-label", tileData.label || workDisplayTitle(item));

        const img = document.createElement("img");
        img.src = withMediaVer(useMobileThumb && tileData.thumb ? tileData.thumb : tileData.src);
        img.alt = tileData.label || workDisplayTitle(item);
        img.loading = rowIdx === 0 ? "eager" : "lazy";
        img.decoding = "async";

        tileBtn.appendChild(img);
        tileBtn.addEventListener("click", () => openZoom(withMediaVer(tileData.src), img.alt));
        rowEl.appendChild(tileBtn);
      });

      stack.appendChild(rowEl);
    });

    canvas.appendChild(stack);
  } else {
    canvas.className = "media-canvas is-single-canvas";
    const img = document.createElement("img");
    img.className = "single-dialog-img";
    const singleSrc = mobileMediaQuery.matches && item.thumb ? item.thumb : item.src;
    img.src = withMediaVer(singleSrc);
    img.alt = workDisplayTitle(item);
    img.loading = "eager";
    img.decoding = "async";
    img.addEventListener("click", () => openZoom(withMediaVer(item.src), img.alt));
    canvas.appendChild(img);
  }

  shell.append(topbar, canvas);
  mediaContent.appendChild(shell);
  canvas.scrollTop = 0;
  void mediaDialog.offsetHeight;
}

function openMediaAt(category, index) {
  if (!mediaDialog || !mediaContent) return;
  const items = category.items || [];
  if (!items.length) return;

  currentModalCategory = category;
  currentModalItems = items;
  currentModalIndex = clamp(index, 0, items.length - 1);

  renderModalContent();
  document.body.classList.add("modal-open");
  if (!mediaDialog.open) mediaDialog.showModal();
}

function navigateModal(delta) {
  const curSig = boardSignature(currentModalItems[currentModalIndex]);
  let nextIndex = currentModalIndex + delta;
  // Skip consecutive cards sharing the exact same full-set collage board
  while (
    nextIndex >= 0 &&
    nextIndex < currentModalItems.length &&
    boardSignature(currentModalItems[nextIndex]) === curSig
  ) {
    nextIndex += delta;
  }
  if (nextIndex < 0 || nextIndex >= currentModalItems.length) return;
  mediaContent?.querySelectorAll("video").forEach(video => video.pause());
  currentModalIndex = nextIndex;
  renderModalContent();
}

function closeMedia() {
  closeZoom();
  mediaContent?.querySelectorAll("video").forEach(video => video.pause());
  document.body.classList.remove("modal-open");
  if (mediaDialog?.open) mediaDialog.close();
}

/* ==================== CONTACT ONE-CLICK COPY ==================== */
function setupCopyContact() {
  document.querySelectorAll("[data-copy]").forEach(link => {
    link.addEventListener("click", async event => {
      event.preventDefault();
      const value = link.dataset.copy;
      const label = link.dataset.copyLabel || "联系方式";
      if (!value) return;

      let copied = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(value);
          copied = true;
        }
      } catch (_) {}

      if (!copied) {
        const input = document.createElement("textarea");
        input.value = value;
        input.setAttribute("readonly", "");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        try {
          copied = document.execCommand("copy");
        } catch (_) {}
        input.remove();
      }

      const hint = link.querySelector("[data-copy-hint]");
      if (copied) {
        link.classList.add("is-copied");
        if (hint) hint.textContent = "✓ 已复制";
        showToast(`已复制${label}：${value}`);
        window.setTimeout(() => {
          link.classList.remove("is-copied");
          if (hint) hint.textContent = "复制";
        }, 2000);
      } else {
        showToast(`${label}：${value}`);
      }
    });
  });
}

/* ==================== ORIGINAL KLEIN-BLUE SIGNATURE MOTIONS (DESKTOP FINE-POINTER ONLY) ==================== */
function setupCursor() {
  if (!cursorLight || isMobileOrTouch()) return;

  window.addEventListener("pointermove", event => {
    if (event.pointerType === "touch") return;
    cursorLight.style.left = `${event.clientX}px`;
    cursorLight.style.top = `${event.clientY}px`;
    cursorLight.classList.add("is-visible");
  }, { passive: true });

  window.addEventListener("pointerleave", () => cursorLight.classList.remove("is-visible"));
}

function splitTextNodes(element) {
  if (!element || element.dataset.textSplit === "true") return;

  const segmenter = typeof Intl !== "undefined" && Intl.Segmenter
    ? new Intl.Segmenter("zh", { granularity: "grapheme" })
    : null;

  const splitText = text => {
    const fragment = document.createDocumentFragment();
    const parts = segmenter ? Array.from(segmenter.segment(text), item => item.segment) : Array.from(text);

    parts.forEach(part => {
      const span = document.createElement("span");
      span.className = "text-char";
      span.textContent = part === " " ? "\u00A0" : part;
      span.setAttribute("aria-hidden", "true");
      fragment.appendChild(span);
    });

    return fragment;
  };

  const walk = node => {
    Array.from(node.childNodes).forEach(child => {
      if (child.nodeType === Node.TEXT_NODE) {
        if (/^\s+$/.test(child.textContent)) return;
        child.replaceWith(splitText(child.textContent));
        return;
      }
      if (child.nodeType === Node.ELEMENT_NODE && !child.matches("script, style, .text-char")) walk(child);
    });
  };

  element.setAttribute("aria-label", element.textContent.replace(/\s+/g, ""));
  walk(element);
  element.dataset.textSplit = "true";
}

function updateScrollTextReveal() {
  document.querySelectorAll("[data-scroll-reveal]").forEach(element => {
    const chars = element.querySelectorAll(".text-char");
    chars.forEach(char => {
      char.style.setProperty("--scroll-opacity", "1");
      char.style.setProperty("--scroll-y", "0px");
    });
  });
}

function setupTextMotion() {
  // Completely disable heavy per-character DOM splitting & proximity reflow loops on touch/mobile or Reduced Motion
  if (isMobileOrTouch() || prefersReducedMotion()) return;

  document.querySelectorAll("[data-scroll-reveal], [data-proximity]").forEach(splitTextNodes);
  updateScrollTextReveal();

  const proximityBlocks = Array.from(document.querySelectorAll("[data-proximity]"));
  let pointer = { x: -9999, y: -9999 };
  let frame = 0;
  const update = () => {
    frame = 0;
    const vh = window.innerHeight;
    proximityBlocks.forEach(block => {
      const br = block.getBoundingClientRect();
      if (br.bottom < -120 || br.top > vh + 120) return;
      const radius = Number(block.dataset.proximityRadius || 110);
      block.querySelectorAll(".text-char").forEach((char, index) => {
        const rect = char.getBoundingClientRect();
        const distance = Math.hypot(pointer.x - (rect.left + rect.width / 2), pointer.y - (rect.top + rect.height / 2));
        const eased = clamp(1 - distance / radius);
        char.style.setProperty("--proximity-scale", (1 + eased * 0.075).toFixed(3));
        char.style.setProperty("--proximity-lift", `${(eased * 7).toFixed(2)}px`);
        char.style.setProperty("--proximity-rotate", `${((index % 2 ? 1 : -1) * eased * 1.4).toFixed(2)}deg`);
      });
    });
  };

  const handleMove = event => {
    if (event.pointerType === "touch") return;
    pointer = { x: event.clientX, y: event.clientY };
    if (!frame) frame = requestAnimationFrame(update);
  };

  window.addEventListener("pointermove", handleMove, { passive: true });
}

function setupRotatingWords() {
  const box = document.querySelector("[data-rotating-words]");
  if (!box) return;

  const words = box.dataset.rotatingWords.split(",").map(word => word.trim()).filter(Boolean);
  let index = 0;

  const render = word => {
    box.innerHTML = "";
    Array.from(word).forEach((char, charIndex) => {
      const span = document.createElement("span");
      span.className = "rotate-char";
      span.style.setProperty("--i", charIndex);
      span.textContent = char === " " ? "\u00A0" : char;
      box.appendChild(span);
    });
  };

  render(words[index]);
  window.setInterval(() => {
    // Pause automatically when hidden, reduced-motion is on, browsing categories, or scrolled past hero
    if (document.hidden || prefersReducedMotion() || homeView?.hidden || window.scrollY > 420) return;
    index = (index + 1) % words.length;
    box.classList.remove("is-changing");
    render(words[index]);
    void box.offsetWidth;
    box.classList.add("is-changing");
  }, 3800);
}

function setupHeaderScrollDepth() {
  const header = document.querySelector(".site-header");
  if (!header) return;
  let scrolled = false;
  const sync = () => {
    const next = window.scrollY > 8;
    if (next === scrolled) return;
    scrolled = next;
    header.classList.toggle("is-scrolled", next);
  };
  sync();
  window.addEventListener("scroll", sync, { passive: true });
}

function setupRevealObserver() {
  const targets = document.querySelectorAll(".section-label, .category-card, .highlight-intro, .highlight-card, .table-list article, .tag-grid span, .about-text, .skills-list span, .resume-mark, .resume-table, .contact-lead, .contact-links a, .big-footer");
  targets.forEach(element => element.classList.add("is-visible"));
}

/* ==================== ROUTING & NAVIGATION ==================== */
function routeFromHash() {
  const hash = window.location.hash || "#top";
  const match = hash.match(/^#works\/(.+)$/);
  if (match) {
    // Support legacy category links -> redirect cleanly to merged 'extended'
    const rawId = match[1];
    const mappedId = ["package", "ip", "web", "creative", "poster", "ui", "editing", "modeling"].includes(rawId) ? "extended" : rawId;
    showCategory(mappedId, { updateHistory: false });
    return;
  }
  showHome(hash, { updateHistory: false });
}

document.querySelector("[data-back-home]")?.addEventListener("click", () => showHome("#top"));

document.querySelectorAll("[data-nav-home]").forEach(link => {
  link.addEventListener("click", event => {
    event.preventDefault();
    const target = link.dataset.navHome || link.getAttribute("href") || "#top";
    showHome(target);
  });
});

document.querySelectorAll("[data-open-all]").forEach(link => {
  link.addEventListener("click", event => {
    event.preventDefault();
    showCategory("all");
  });
});

document.querySelectorAll("[data-highlight-category]").forEach(card => {
  card.addEventListener("click", () => showCategory(card.dataset.highlightCategory));
});

window.addEventListener("hashchange", routeFromHash);

zoomCloseBtn?.addEventListener("click", event => {
  event.stopPropagation();
  closeZoom();
});
zoomLightbox?.addEventListener("click", closeZoom);
mediaDialog?.addEventListener("click", event => {
  if (event.target === mediaDialog) closeMedia();
});
mediaDialog?.addEventListener("close", () => {
  closeZoom();
  mediaDialog.classList.remove("is-dragging", "is-snap-back", "is-dismissing");
  mediaDialog.style.transform = "";
  mediaDialog.style.opacity = "";
  mediaContent?.querySelectorAll("video").forEach(video => video.pause());
  document.body.classList.remove("modal-open");
});
window.addEventListener("keydown", event => {
  if (zoomLightbox?.open) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeZoom();
    }
    return;
  }
  if (mediaDialog?.open) {
    if (event.key === "Escape") closeMedia();
    if (event.key === "ArrowLeft") navigateModal(-1);
    if (event.key === "ArrowRight") navigateModal(1);
    return;
  }
  if (!homeView?.hidden && document.activeElement?.tagName !== "INPUT") {
    if (event.key === "ArrowLeft") stepHero(-1);
    if (event.key === "ArrowRight") stepHero(1);
  }
});

setupCursor();
setupHeaderScrollDepth();
setupRotatingWords();
setupHeroCarousel();
setupCopyContact();
setupTextMotion();
setupRevealObserver();
routeFromHash();
