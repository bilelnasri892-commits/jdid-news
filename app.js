/**
 * jdid news - by joy
 * -----------------------------------------
 * ملف JavaScript الرئيسي
 * - يقرأ الأخبار والإعلانات وإعدادات التواصل من Firestore (قراءة فقط)
 * - لا يوجد تسجيل دخول / إدارة / تعليقات / عداد مشاهدات
 *
 * مهم: ضع إعدادات Firebase الخاصة بك في الكائن FIREBASE_CONFIG أدناه.
 */

(function () {
  "use strict";

  // =========================
  // 1) إعدادات Firebase (عدّل هنا)
  // =========================
  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyCIimI86YJhgoK6U1ca5kcUbXA7XkZNOKU",
    authDomain: "jdid-news.firebaseapp.com",
    projectId: "jdid-news",
    storageBucket: "jdid-news.firebasestorage.app",
    messagingSenderId: "777463291868",
    appId: "1:777463291868:web:50a6ac3e3d373a11a9f919"
  };

  // =========================
  // 2) عناصر الصفحة
  // =========================
  const els = {
    urgentBanner: document.getElementById("urgentBanner"),
    urgentText: document.getElementById("urgentText"),
    todayDate: document.getElementById("todayDate"),
    categoryFilters: document.getElementById("categoryFilters"),
    postsGrid: document.getElementById("postsGrid"),
    emptyState: document.getElementById("emptyState"),
    adsSection: document.getElementById("adsSection"),
    adsGrid: document.getElementById("adsGrid"),
    contactLinks: document.getElementById("contactLinks"),
    noContact: document.getElementById("noContact"),
    footerYear: document.getElementById("footerYear")
  };

  // =========================
  // 3) حالة بسيطة
  // =========================
  let allPosts = [];
  let activeCategory = "all";
  let db = null;

  // =========================
  // 4) أدوات مساعدة
  // =========================
  function escapeHTML(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function normalizeUrl(url) {
    const v = String(url ?? "").trim();
    if (!v) return "";
    if (/^https?:\/\//i.test(v)) return v;
    if (/^mailto:/i.test(v) || /^tel:/i.test(v)) return v;
    if (/^data:image\//i.test(v)) return v;
    if (/^(\/|\.\/|\.\.\/|blob:)/i.test(v)) return v;
    return "https://" + v.replace(/^\/+/, "");
  }

  function isValidHttpUrl(url) {
    try {
      const u = new URL(normalizeUrl(url));
      return u.protocol === "http:" || u.protocol === "https:";
    } catch {
      return false;
    }
  }

  function resolveImageUrl(url) {
    const raw = String(url ?? "").trim();
    if (!raw) return "";
    if (/^data:image\/[a-zA-Z0-9.+-]+(;base64)?,/i.test(raw)) {
      return raw;
    }
    if (/^(\/|\.\/|\.\.\/|blob:)/i.test(raw)) {
      return raw;
    }
    const normalized = normalizeUrl(raw);
    if (isValidHttpUrl(normalized)) {
      return normalized;
    }
    return "";
  }

  function cleanPhone(value) {
    return String(value || "").trim().replace(/[^\d+]/g, "");
  }

  function cleanWhatsapp(value) {
    // wa.me يتطلب أرقام فقط بدون +
    return String(value || "").trim().replace(/[^\d]/g, "");
  }

  function toDate(value) {
    if (!value) return null;
    if (value instanceof Date) return value;
    if (typeof value.toDate === "function") return value.toDate(); // Firestore Timestamp
    if (typeof value === "number") return new Date(value);
    if (typeof value === "string") {
      const d = new Date(value);
      return isNaN(d.getTime()) ? null : d;
    }
    if (typeof value === "object" && typeof value.seconds === "number") {
      return new Date(value.seconds * 1000);
    }
    return null;
  }

  function formatDate(value) {
    const d = toDate(value);
    if (!d) return "—";
    try {
      return new Intl.DateTimeFormat("ar-DZ", {
        day: "numeric",
        month: "long",
        year: "numeric"
      }).format(d);
    } catch {
      return d.toLocaleDateString("ar-DZ");
    }
  }

  function formatToday() {
    const d = new Date();
    try {
      return new Intl.DateTimeFormat("ar-DZ", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
      }).format(d);
    } catch {
      return d.toLocaleDateString("ar-DZ");
    }
  }

  function showToast(message) {
    let toast = document.querySelector(".toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toast.classList.remove("show"), 2000);
  }

  function getPostLink(postId) {
    const url = new URL(window.location.href);
    url.hash = postId ? `post-${postId}` : "";
    return url.toString();
  }

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {
      // fallback below
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  function isFirebaseConfigured() {
    const values = Object.values(FIREBASE_CONFIG);
    return values.every(v => typeof v === "string" && v.trim() && !v.includes("PASTE_YOUR_"));
  }

  // =========================
  // 5) تهيئة Firebase
  // =========================
  function initFirebase() {
    if (!isFirebaseConfigured()) {
      console.warn("Firebase config is missing. Please edit FIREBASE_CONFIG in app.js.");
      return false;
    }
    if (typeof firebase === "undefined") {
      console.error("Firebase SDK not loaded.");
      return false;
    }
    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(FIREBASE_CONFIG);
      }
      db = firebase.firestore();
      return true;
    } catch (err) {
      console.error("Firebase init error:", err);
      return false;
    }
  }

  // =========================
  // 6) جلب البيانات من Firestore
  // =========================
  async function loadPosts() {
    // آخر 30 خبرًا مرتبة من الأحدث للأقدم
    const snap = await db.collection("posts").orderBy("createdAt", "desc").limit(30).get();
    const posts = [];
    snap.forEach(doc => {
      const data = doc.data() || {};
      posts.push({
        id: doc.id,
        title: String(data.title || "بدون عنوان"),
        body: String(data.body || ""),
        category: String(data.category || "عام").trim() || "عام",
        imageUrl: String(data.imageUrl || "").trim(),
        whatsapp: cleanWhatsapp(data.whatsapp),
        phone: cleanPhone(data.phone),
        facebook: String(data.facebook || "").trim(),
        urgent: Boolean(data.urgent),
        createdAt: data.createdAt || null
      });
    });
    return posts;
  }

  async function loadAds() {
    // نقرأ الإعلانات ونرشح النشطة فقط
    // (تصفية active في العميل لتجنب الحاجة لمؤشر مركب؛ يمكن لاحقًا جعلها Query مع index)
    const snap = await db.collection("ads").get();
    const ads = [];
    snap.forEach(doc => {
      const data = doc.data() || {};
      if (data.active === true) {
        ads.push({
          id: doc.id,
          title: String(data.title || "إعلان"),
          description: String(data.description || ""),
          imageUrl: String(data.imageUrl || "").trim(),
          whatsapp: cleanWhatsapp(data.whatsapp),
          phone: cleanPhone(data.phone),
          facebook: String(data.facebook || "").trim(),
          createdAt: data.createdAt || null
        });
      }
    });

    // ترتيب الأحدث أولاً
    ads.sort((a, b) => {
      const da = toDate(a.createdAt);
      const dbb = toDate(b.createdAt);
      const ta = da ? da.getTime() : 0;
      const tb = dbb ? dbb.getTime() : 0;
      return tb - ta;
    });

    return ads;
  }

  async function loadContactSettings() {
    const doc = await db.collection("settings").doc("contact").get();
    if (!doc.exists) return null;
    const data = doc.data() || {};
    return {
      whatsapp: cleanWhatsapp(data.whatsapp),
      phone: cleanPhone(data.phone),
      facebook: String(data.facebook || "").trim()
    };
  }

  // =========================
  // 7) العرض (Render)
  // =========================
  function renderUrgent(posts) {
    if (!els.urgentText) return;
    if (!posts.length) {
      els.urgentText.textContent = "لا توجد أخبار حالياً.";
      return;
    }
    // أحدث خبر (القائمة مرتبة مسبقًا من الأحدث)
    const latest = posts[0];
    els.urgentText.textContent = latest.title || "آخر المستجدات";
  }

  function buildCategoryFilters(posts) {
    // استخراج التصنيفات الفريدة
    const categories = [];
    const seen = new Set();

    posts.forEach(post => {
      const cat = String(post.category || "").trim();
      if (!cat) return;
      const key = cat.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      categories.push(cat);
    });

    // إعادة بناء الأزرار (مع الحفاظ على زر "الكل")
    els.categoryFilters.innerHTML = `
      <button class="filter-btn active" data-category="all">الكل</button>
      ${categories.map(cat => `
        <button class="filter-btn" data-category="${escapeHTML(cat)}">${escapeHTML(cat)}</button>
      `).join("")}
    `;

    els.categoryFilters.querySelectorAll(".filter-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        activeCategory = btn.getAttribute("data-category") || "all";
        els.categoryFilters.querySelectorAll(".filter-btn").forEach(b => {
          b.classList.toggle("active", b === btn);
        });
        renderPosts();
      });
    });
  }

  function getFilteredPosts() {
    if (activeCategory === "all") return [...allPosts];
    const target = activeCategory.toLowerCase();
    return allPosts.filter(p => String(p.category || "").trim().toLowerCase() === target);
  }

  function renderPosts() {
    const posts = getFilteredPosts().filter((p) => !p.urgent);

    if (!posts.length) {
      els.postsGrid.innerHTML = "";
      els.emptyState.classList.remove("hidden");
      return;
    }

    els.emptyState.classList.add("hidden");
    els.postsGrid.innerHTML = posts.map(post => createPostCard(post)).join("");

    // ربط أزرار المشاركة
    els.postsGrid.querySelectorAll("[data-share-post]").forEach(btn => {
      btn.addEventListener("click", () => handleSharePost(btn));
    });
  }

  function createPostCard(post) {
    const image = resolveImageUrl(post && post.imageUrl);
    const dateText = formatDate(post.createdAt);
    const category = post.category || "عام";
    const safeTitle = escapeHTML(post.title);
    const safeBody = escapeHTML(post.body);
    const safeCategory = escapeHTML(category);
    const safeDate = escapeHTML(dateText);
    const postLink = getPostLink(post.id);

    const mediaHTML = image
      ? `
        <div class="card-media">
          <img src="${escapeHTML(image)}" alt="${safeTitle}" loading="lazy" onerror="var w=this.closest('.card-media');if(w){w.remove();}else{this.remove();}">
        </div>`
      : "";

    const contactButtons = [];

    if (post && post.whatsapp) {
      const wa = cleanWhatsapp(post.whatsapp);
      if (wa) {
        contactButtons.push(`
          <a class="btn btn-contact solid" href="https://wa.me/${escapeHTML(wa)}" target="_blank" rel="noopener noreferrer" aria-label="واتساب">
            ${whatsappIcon()}
            <span>واتساب</span>
          </a>
        `);
      }
    }

    if (post && post.phone) {
      const phone = cleanPhone(post.phone);
      if (phone) {
        contactButtons.push(`
          <a class="btn btn-contact" href="tel:${escapeHTML(phone)}" aria-label="اتصال">
            ${phoneIcon()}
            <span>اتصال</span>
          </a>
        `);
      }
    }

    if (post && post.facebook && isValidHttpUrl(post.facebook)) {
      contactButtons.push(`
        <a class="btn btn-contact" href="${escapeHTML(normalizeUrl(post.facebook))}" target="_blank" rel="noopener noreferrer" aria-label="فيسبوك">
          ${facebookIcon()}
          <span>فيسبوك</span>
        </a>
      `);
    }

    const contactHTML = contactButtons.length
      ? `<div class="ad-contact">${contactButtons.join("")}</div>`
      : "";

    return `
      <article class="card post-card" id="post-${escapeHTML(post.id)}">
        ${mediaHTML}
        <div class="card-body">
          <div class="card-meta">
            <span class="card-category">${safeCategory}</span>
            <span class="meta-dot">•</span>
            <span>${safeDate}</span>
          </div>
          <h3 class="card-title">${safeTitle}</h3>
          <p class="card-text clamp-3">${safeBody}</p>
          ${contactHTML}
          <div class="card-footer">
            <div class="card-actions">
              <button
                class="btn btn-share"
                type="button"
                data-share-post="1"
                data-title="${escapeHTML(encodeURIComponent(post.title || 'خبر من jdid news'))}"
                data-url="${escapeHTML(postLink)}"
                aria-label="مشاركة الخبر"
                title="مشاركة"
              >
                ${shareIcon()}
                <span>مشاركة</span>
              </button>
            </div>
          </div>
        </div>
      </article>
    `;
  }

  function renderAds(ads) {
    if (!ads || !ads.length) {
      els.adsSection.classList.add("hidden");
      els.adsGrid.innerHTML = "";
      return;
    }

    els.adsSection.classList.remove("hidden");
    els.adsGrid.innerHTML = ads.map(ad => createAdCard(ad)).join("");
  }

  function createAdCard(ad) {
    const image = resolveImageUrl(ad && ad.imageUrl);
    const safeTitle = escapeHTML(ad.title);
    const safeDesc = escapeHTML(ad.description);
    const dateText = formatDate(ad.createdAt);

    const mediaHTML = image
      ? `
        <div class="card-media">
          <img src="${escapeHTML(image)}" alt="${safeTitle}" loading="lazy" onerror="var w=this.closest('.card-media');if(w){w.remove();}else{this.remove();}">
        </div>`
      : "";

    // أزرار التواصل (تظهر فقط حسب الحقول المتوفرة)
    const contactButtons = [];

    if (ad.whatsapp) {
      const wa = cleanWhatsapp(ad.whatsapp);
      if (wa) {
        contactButtons.push(`
          <a class="btn btn-contact solid" href="https://wa.me/${escapeHTML(wa)}" target="_blank" rel="noopener noreferrer" aria-label="واتساب">
            ${whatsappIcon()}
            <span>واتساب</span>
          </a>
        `);
      }
    }

    if (ad.phone) {
      const phone = cleanPhone(ad.phone);
      if (phone) {
        contactButtons.push(`
          <a class="btn btn-contact" href="tel:${escapeHTML(phone)}" aria-label="اتصال">
            ${phoneIcon()}
            <span>اتصال</span>
          </a>
        `);
      }
    }

    if (ad.facebook && isValidHttpUrl(ad.facebook)) {
      contactButtons.push(`
        <a class="btn btn-contact" href="${escapeHTML(normalizeUrl(ad.facebook))}" target="_blank" rel="noopener noreferrer" aria-label="فيسبوك">
          ${facebookIcon()}
          <span>فيسبوك</span>
        </a>
      `);
    }

    const contactHTML = contactButtons.length
      ? `<div class="ad-contact">${contactButtons.join("")}</div>`
      : "";

    return `
      <article class="card ad-card">
        ${mediaHTML}
        <div class="card-body">
          <div class="card-meta">
            <span class="card-category">إعلان</span>
            <span class="meta-dot">•</span>
            <span>${escapeHTML(dateText)}</span>
          </div>
          <h3 class="card-title">${safeTitle}</h3>
          ${ad.description ? `<p class="card-text">${safeDesc}</p>` : ""}
          ${contactHTML}
        </div>
      </article>
    `;
  }

  function renderContact(contact) {
    const links = [];

    if (contact && contact.whatsapp) {
      const wa = cleanWhatsapp(contact.whatsapp);
      if (wa) {
        links.push(`
          <a class="contact-link" href="https://wa.me/${escapeHTML(wa)}" target="_blank" rel="noopener noreferrer">
            ${whatsappIcon()}
            <span>واتساب</span>
          </a>
        `);
      }
    }

    if (contact && contact.phone) {
      const phone = cleanPhone(contact.phone);
      if (phone) {
        links.push(`
          <a class="contact-link" href="tel:${escapeHTML(phone)}">
            ${phoneIcon()}
            <span>اتصال</span>
          </a>
        `);
      }
    }

    if (contact && contact.facebook && isValidHttpUrl(contact.facebook)) {
      links.push(`
        <a class="contact-link" href="${escapeHTML(normalizeUrl(contact.facebook))}" target="_blank" rel="noopener noreferrer">
          ${facebookIcon()}
          <span>فيسبوك</span>
        </a>
      `);
    }

    if (!links.length) {
      els.contactLinks.innerHTML = "";
      els.noContact.classList.remove("hidden");
      return;
    }

    els.noContact.classList.add("hidden");
    els.contactLinks.innerHTML = links.join("");
  }

  // =========================
  // 8) المشاركة (واتساب / نسخ الرابط)
  // =========================
  async function handleSharePost(btn) {
    const rawTitle = btn.getAttribute("data-title") || "خبر من jdid news";
    // نفك ترميز URI/HTML البسيط للعنوان عند المشاركة
    let title = rawTitle;
    try { title = decodeURIComponent(rawTitle); } catch (_) {}
    title = title.replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    const url = btn.getAttribute("data-url") || window.location.href;
    const text = `${title}\n${url}`;

    // 1) Web Share API (مناسب للجوال)
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (_) {
        // أُلغي أو فشل -> نتابع
      }
    }

    // 2) واتساب (خيار بسيط)
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    const win = window.open(waUrl, "_blank", "noopener,noreferrer");

    // 3) إذا مُنع فتح النافذة، ننسخ الرابط كبديل
    if (!win) {
      const ok = await copyToClipboard(url);
      showToast(ok ? "تم نسخ الرابط." : "تعذر المشاركة.");
    }
  }

  // =========================
  // 9) حالات التحميل/الخطأ
  // =========================
  function renderLoading() {
    const skeleton = `
      <div class="skeleton-card">
        <div class="skeleton-media"></div>
        <div class="skeleton-body">
          <div class="skeleton-line short"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line medium"></div>
        </div>
      </div>
    `;
    els.postsGrid.innerHTML = skeleton + skeleton + skeleton + skeleton;
    els.adsGrid.innerHTML = skeleton + skeleton;
  }

  function renderConfigError() {
    if (els.urgentText) els.urgentText.textContent = "يرجى ربط إعدادات Firebase في ملف app.js";
    els.postsGrid.innerHTML = "";
    els.emptyState.classList.remove("hidden");
    els.emptyState.textContent = "لم يتم ربط Firebase بعد. افتح ملف app.js وضع إعدادات مشروعك في FIREBASE_CONFIG.";
    els.adsSection.classList.add("hidden");
    els.noContact.classList.remove("hidden");
  }

  function renderLoadError() {
    if (els.urgentText) els.urgentText.textContent = "تعذر تحميل الأخبار حالياً.";
    els.postsGrid.innerHTML = "";
    els.emptyState.classList.remove("hidden");
    els.emptyState.textContent = "حدث خطأ أثناء تحميل البيانات. تأكد من إعدادات Firebase والصلاحيات (القراءة مسموحة).";
  }

  // =========================
  // 10) أيقونات SVG بسيطة
  // =========================
  function shareIcon() {
    return `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="18" cy="5" r="3"></circle>
        <circle cx="6" cy="12" r="3"></circle>
        <circle cx="18" cy="19" r="3"></circle>
        <path d="M8.59 13.51l6.83 3.98"></path>
        <path d="M15.41 6.51L8.59 10.49"></path>
      </svg>
    `;
  }

  function whatsappIcon() {
    return `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M20 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-4.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
      </svg>
    `;
  }

  function phoneIcon() {
    return `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.15 12.81 19.79 19.79 0 0 1 1.08 4.16 2 2 0 0 1 3.06 2h3a2 2 0 0 1 2 1.72c.13 1 .37 1.98.72 2.92a2 2 0 0 1-.45 2.11L7.09 10a16 16 0 0 0 6.91 6.91l1.27-1.27a2 2 0 0 1 2.11-.45c.94.35 1.92.59 2.92.72A2 2 0 0 1 22 16.92z"></path>
      </svg>
    `;
  }

  function facebookIcon() {
    return `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path>
      </svg>
    `;
  }

  // =========================
  // 11) التشغيل
  // =========================
  async function init() {
    // التاريخ والسنة
    els.todayDate.textContent = formatToday();
    els.footerYear.textContent = String(new Date().getFullYear());

    // حالة تحميل
    renderLoading();

    // تهيئة Firebase
    const ok = initFirebase();
    if (!ok) {
      renderConfigError();
      return;
    }

    try {
      // تحميل البيانات بالتوازي
      const [posts, ads, contact] = await Promise.all([
        loadPosts(),
        loadAds(),
        loadContactSettings().catch(() => null) // إذا لم يوجد المستند لا نكسر الصفحة
      ]);

      allPosts = posts;

      // شريط العاجل + التصنيفات + الأخبار
      renderUrgent(allPosts);
      buildCategoryFilters(allPosts);
      renderPosts();

      // الإعلانات
      renderAds(ads);

      // تواصل الفوتر
      renderContact(contact);

      // إذا كان الرابط يحتوي hash لخبر معين، مرّر إليه
      scrollToHashIfNeeded();
    } catch (err) {
      console.error("Load error:", err);
      renderLoadError();
    }
  }

  function scrollToHashIfNeeded() {
    const hash = window.location.hash;
    if (!hash || !hash.startsWith("#post-")) return;
    const el = document.querySelector(hash);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.style.boxShadow = "0 0 0 2px rgba(215,25,32,0.18), 0 4px 18px rgba(0,0,0,0.05)";
    }
  }

  // تشغيل عند جاهزية الصفحة
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
```[cite: 4]