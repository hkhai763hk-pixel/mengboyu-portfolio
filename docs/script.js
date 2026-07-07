const data = window.PORTFOLIO_DATA || { categories: [] };
const cursorLight = document.querySelector(".cursor-light");
const homeView = document.querySelector("[data-home-view]");
const categoryView = document.querySelector("[data-category-view]");
const heroCarousel = document.querySelector("[data-hero-carousel]");
const categoryTabs = document.querySelector("[data-category-tabs]");
const worksGallery = document.querySelector("[data-works-gallery]");
const categoryTitle = document.querySelector("[data-category-title]");
const categoryCount = document.querySelector("[data-category-count]");
const mediaDialog = document.querySelector("[data-media-dialog]");
const mediaContent = document.querySelector("[data-media-content]");
const closeMediaButton = document.querySelector("[data-close-media]");

const categories = data.categories || [];
const categoryById = new Map(categories.map(category => [category.id, category]));
let activeCategoryId = "all";
let heroTimer = 0;
let heroQueue = [];
let lastHeroId = "";
let lastHeroSrc = "";
let heroRenderToken = 0;
let heroLoading = false;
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

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function shuffled(list) {
  return [...list].sort(() => Math.random() - 0.5);
}

function isHomepageHeroItem(item) {
  return true;
}

function applyImageTheme(image, target) {
  if (!image || !target) return;

  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;

    const width = 24;
    const height = 24;
    canvas.width = width;
    canvas.height = height;
    context.drawImage(image, 0, 0, width, height);

    const { data } = context.getImageData(0, 0, width, height);
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;

    for (let index = 0; index < data.length; index += 16) {
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const alpha = data[index + 3];
      if (alpha < 180) continue;
      if (red > 238 && green > 238 && blue > 238) continue;
      if (red < 18 && green < 18 && blue < 18) continue;
      r += red;
      g += green;
      b += blue;
      count += 1;
    }

    if (!count) return;

    target.style.setProperty("--hero-theme", `rgb(${Math.round(r / count)} ${Math.round(g / count)} ${Math.round(b / count)})`);
  } catch (error) {
    target.style.removeProperty("--hero-theme");
  }
}

function mediaElement(item, className = "") {
  if (item.type === "video") {
    const video = document.createElement("video");
    video.className = className;
    if (item.poster) video.poster = item.poster;
    if (className.includes("dialog-media")) {
      video.src = item.src;
    } else {
      video.dataset.src = item.src;
    }
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.autoplay = false;
    video.preload = className.includes("dialog-media") ? "metadata" : "none";
    return video;
  }

  const image = document.createElement("img");
  image.className = className;
  image.src = item.src;
  image.alt = item.title;
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("load", () => {
    image.classList.toggle("is-landscape", image.naturalWidth >= image.naturalHeight);
    image.classList.toggle("is-portrait", image.naturalWidth < image.naturalHeight);
  }, { once: true });
  return image;
}

function cleanVisibleText(text) {
  return String(text || "")
    .replace(/product/gi, "产品图")
    .replace(/scene/gi, "场景图")
    .replace(/origin/gi, "IP 形象")
    .replace(/portfolio/gi, "作品集")
    .trim();
}

function allWorksCategory() {
  return {
    id: "all",
    title: "全部作品",
    subtitle: "",
    motion: "all",
    items: categories.flatMap(category => category.items.map(item => ({ ...item, categoryTitle: category.title })))
  };
}

function workDisplayTitle(item) {
  return cleanVisibleText(item.group || item.categoryTitle || item.title || "作品");
}

function renderHeroCarousel() {
  if (!heroCarousel || !categories.length) return;
  if (heroLoading) return;
  const renderToken = ++heroRenderToken;

  if (!heroQueue.length) {
    const uniqueHeroItems = new Map();
    const allImageItems = [];
    categories.forEach(category => {
      category.items
        .filter(item => item.type === "image")
        .forEach(item => {
          allImageItems.push({ category, item });
        });
    });

    const preferredHeroItems = allImageItems.filter(({ item }) => isHomepageHeroItem(item));
    const sourceItems = preferredHeroItems.length ? preferredHeroItems : allImageItems;
    sourceItems.forEach(({ category, item }) => {
      if (!uniqueHeroItems.has(item.src)) uniqueHeroItems.set(item.src, { category, item });
    });

    heroQueue = shuffled([...uniqueHeroItems.values()]);
    if (heroQueue.length > 1 && (heroQueue[0].item.id === lastHeroId || heroQueue[0].item.src === lastHeroSrc)) {
      heroQueue.push(heroQueue.shift());
    }
  }

  let picked = heroQueue.shift();
  if (heroQueue.length && picked?.item.src === lastHeroSrc) {
    heroQueue.push(picked);
    picked = heroQueue.shift();
  }
  const category = picked?.category;
  const item = picked?.item;
  if (!category || !item) return;
  lastHeroId = item.id;
  lastHeroSrc = item.src;

  const button = document.createElement("button");
  button.className = `hero-work hero-motion-${category.motion}`;
  button.type = "button";
  button.dataset.category = category.id;

  const media = mediaElement(item, "hero-media");
  if (media.tagName === "IMG") {
    media.loading = "eager";
    media.fetchPriority = "high";
  }
  const backdrop = document.createElement("span");
  backdrop.className = "hero-backdrop";
  backdrop.style.backgroundImage = `url("${item.src}")`;

  const updateHeroOrientation = () => {
    if (media.tagName !== "IMG") return;
    const portrait = media.naturalWidth < media.naturalHeight;
    const landscape = media.naturalWidth > media.naturalHeight;
    button.classList.toggle("is-portrait-work", portrait);
    button.classList.toggle("is-landscape-work", landscape);
    applyImageTheme(media, button);
  };

  if (media.tagName === "IMG") {
    media.addEventListener("load", updateHeroOrientation, { once: true });
    if (media.complete) updateHeroOrientation();
  }

  button.setAttribute("aria-label", `查看${category.title}`);
  button.append(backdrop, media);
  button.addEventListener("click", () => showCategory(category.id));

  const commitSlide = () => {
    if (renderToken !== heroRenderToken) return;
    heroLoading = false;
    updateHeroOrientation();
    heroCarousel.replaceChildren(button);
  };

  if (media.tagName === "IMG" && !media.complete) {
    heroLoading = true;
    media.addEventListener("load", commitSlide, { once: true });
    media.addEventListener("error", () => {
      heroLoading = false;
      if (renderToken === heroRenderToken) renderHeroCarousel();
    }, { once: true });
    return;
  }

  commitSlide();

  if (media.tagName === "VIDEO") {
    media.play().catch(() => {});
  }
}

function startHeroCarousel() {
  renderHeroCarousel();
  window.clearInterval(heroTimer);
  heroTimer = window.setInterval(renderHeroCarousel, 1600);
}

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
}

function renderWorks(category) {
  if (!worksGallery) return;

  worksGallery.className = `works-gallery motion-${category.motion}`;
  worksGallery.innerHTML = "";

  category.items.forEach((item, index) => {
    const button = document.createElement("button");
    button.className = `work-item work-${item.type}`;
    button.type = "button";
    button.style.setProperty("--i", index);
    button.dataset.motion = item.motion;

    const frame = document.createElement("span");
    frame.className = "work-media-frame";
    frame.appendChild(mediaElement(item, "work-media"));

    button.setAttribute("aria-label", workDisplayTitle(item));
    button.append(frame);
    button.addEventListener("click", () => {
      if (item.link) {
        window.open(item.link, "_blank", "noopener,noreferrer");
        return;
      }
      openMedia(item, category);
    });
    worksGallery.appendChild(button);

    const video = button.querySelector("video");
    if (video) {
      if (lazyVideoObserver) {
        lazyVideoObserver.observe(video);
      } else if (video.dataset.src && !video.src) {
        video.src = video.dataset.src;
        video.play().catch(() => {});
      }
    }
  });

  requestAnimationFrame(() => {
    worksGallery.querySelectorAll(".work-item").forEach(item => item.classList.add("is-visible"));
  });
}

function showCategory(categoryId) {
  const category = categoryId === "all" ? allWorksCategory() : categoryById.get(categoryId) || allWorksCategory();
  if (!category) return;

  activeCategoryId = category.id;
  document.body.classList.add("is-category");
  homeView.hidden = true;
  categoryView.hidden = false;
  categoryTitle.textContent = category.title;
  if (categoryCount) categoryCount.textContent = "";
  renderCategoryTabs();
  renderWorks(category);
  window.history.replaceState(null, "", `#works/${category.id}`);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showHome() {
  document.body.classList.remove("is-category");
  categoryView.hidden = true;
  homeView.hidden = false;
  window.history.replaceState(null, "", "#top");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openMedia(item, category) {
  if (!mediaDialog || !mediaContent) return;

  mediaContent.innerHTML = "";
  const shell = document.createElement("article");
  shell.className = "media-shell";

  const header = document.createElement("header");
  header.innerHTML = `<p>${category.title}</p><h2>${workDisplayTitle(item)}</h2>`;

  const media = mediaElement(item, "dialog-media");
  if (media.tagName === "VIDEO") {
    media.controls = true;
    media.muted = true;
    media.loop = false;
    media.autoplay = true;
  }

  shell.append(header, media);
  mediaContent.appendChild(shell);
  mediaDialog.showModal();

  if (media.tagName === "VIDEO") {
    media.play().catch(() => {});
  }
}

function closeMedia() {
  mediaContent?.querySelectorAll("video").forEach(video => video.pause());
  mediaDialog?.close();
}

function setupCursor() {
  if (!cursorLight) return;

  window.addEventListener("pointermove", event => {
    cursorLight.style.left = `${event.clientX}px`;
    cursorLight.style.top = `${event.clientY}px`;
    cursorLight.classList.add("is-visible");
  });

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
    const rect = element.getBoundingClientRect();
    const chars = element.querySelectorAll(".text-char");
    const progress = clamp((window.innerHeight * 0.84 - rect.top) / (rect.height + window.innerHeight * 0.38));
    const total = Math.max(chars.length - 1, 1);

    chars.forEach((char, index) => {
      const stagger = index / total;
      const local = clamp((progress - stagger * 0.52) / 0.26);
      const eased = 1 - Math.pow(1 - local, 3);
      char.style.setProperty("--scroll-opacity", (0.12 + eased * 0.88).toFixed(3));
      char.style.setProperty("--scroll-y", `${(24 - eased * 24).toFixed(2)}px`);
    });
  });
}

function setupTextMotion() {
  document.querySelectorAll("[data-scroll-reveal], [data-proximity]").forEach(splitTextNodes);
  updateScrollTextReveal();
  window.addEventListener("scroll", () => requestAnimationFrame(updateScrollTextReveal), { passive: true });

  let pointer = { x: -9999, y: -9999 };
  let frame = 0;
  const update = () => {
    frame = 0;
    document.querySelectorAll("[data-proximity]").forEach(block => {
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
    pointer = { x: event.clientX, y: event.clientY };
    if (!frame) frame = requestAnimationFrame(update);
  };

  window.addEventListener("pointermove", handleMove);
  window.addEventListener("mousemove", handleMove);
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
      span.textContent = char;
      box.appendChild(span);
    });
  };

  render(words[index]);
  window.setInterval(() => {
    index = (index + 1) % words.length;
    box.classList.remove("is-changing");
    render(words[index]);
    void box.offsetWidth;
    box.classList.add("is-changing");
  }, 1500);
}

function setupRevealObserver() {
  const targets = document.querySelectorAll(".section-label, .category-card, .highlight-intro, .highlight-card, .table-list article, .tag-grid span, .about-text, .skills-list span, .resume-mark, .resume-table, .contact-lead, .contact-links a, .big-footer");
  targets.forEach(element => element.classList.add("reveal"));

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });

  targets.forEach(element => observer.observe(element));
}

function routeFromHash() {
  const match = window.location.hash.match(/^#works\/(.+)$/);
  if (match) showCategory(match[1]);
}

document.querySelector("[data-back-home]")?.addEventListener("click", showHome);
document.querySelectorAll("[data-open-all], .nav-links a[href='#works']").forEach(link => {
  link.addEventListener("click", event => {
    event.preventDefault();
    showCategory("all");
  });
});
document.querySelectorAll("[data-highlight-category]").forEach(card => {
  card.addEventListener("click", () => showCategory(card.dataset.highlightCategory));
});
closeMediaButton?.addEventListener("click", closeMedia);
mediaDialog?.addEventListener("click", event => {
  if (event.target === mediaDialog) closeMedia();
});
mediaDialog?.addEventListener("close", () => mediaContent?.querySelectorAll("video").forEach(video => video.pause()));
window.addEventListener("keydown", event => {
  if (event.key === "Escape") closeMedia();
});

setupCursor();
setupRotatingWords();
startHeroCarousel();
setupTextMotion();
setupRevealObserver();
routeFromHash();
