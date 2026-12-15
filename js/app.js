// 網站程式：讀取 data/timeline.json，產生時間軸、篩選與搜尋。一般情況不需要修改此檔。
let DATA = null;
const activeCats = new Set(); // 目前選取的分類（空 = 全部）
const activeTags = new Set(); // 目前選取的標籤（要同時符合）
const allChips = [];          // 所有篩選按鈕（清除用）
const navLinks = {};          // era id -> 導覽連結
let query = "";
let ticking = false;
let io = null;                // 捲動進場動畫的觀察器
let filterBtn = null;         // 手機版「搜尋／篩選」按鈕
const collapsedEras = new Set(); // 已收合的時期（會記住）
try { JSON.parse(localStorage.getItem("mj-era-collapsed") || "[]").forEach((x) => collapsedEras.add(x)); } catch (e) {}

let introOpen = true;          // 還在進站畫面時，先不播放時間軸的進場動畫
const $ = (id) => document.getElementById(id);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// 日期可為 "1979" / "1979-08" / "1979-08-10"，不補不存在的月日
function dateParts(d) {
  const [y, m, day] = String(d).split("-").map(Number);
  return { y, m: m || 0, d: day || 0 };
}
function dateKey(d) { const p = dateParts(d); return p.y * 10000 + p.m * 100 + p.d; }
function dateLabel(d) {
  const p = dateParts(d);
  if (p.d) return `${p.y} 年 ${p.m} 月 ${p.d} 日`;
  if (p.m) return `${p.y} 年 ${p.m} 月`;
  return `${p.y} 年`;
}

function tagInfo(key) {
  return (DATA.tags && DATA.tags[key]) || { name_zh: key, color: "#999" };
}
// 設定顏色：淺色用 color，深色模式用 color_dark（沒填就沿用 color）
function setColor(node, info) {
  node.style.setProperty("--c-l", info.color);
  if (info.color_dark) node.style.setProperty("--c-d", info.color_dark);
}

function matches(ev) {
  if (activeCats.size && !activeCats.has(ev.category)) return false;
  const tags = ev.tags || [];
  for (const t of activeTags) if (!tags.includes(t)) return false;
  if (!query) return true;
  const cat = DATA.categories[ev.category];
  const text = [ev.title_zh, ev.title, ev.summary, ev.category, cat && cat.name_zh, ev.source, dateLabel(ev.date), ev.date,
    ...tags.map((t) => tagInfo(t).name_zh)].join(" ").toLowerCase();
  return text.includes(query);
}

// 網站設定：頁首照片、最後更新日期（來自 timeline.json 的 "site"）
function applySite() {
  const s = DATA.site || {};
  if (s.banner_image) {
    const m = $("intro");
    m.style.backgroundImage =
      `linear-gradient(rgba(0,0,0,.55),rgba(0,0,0,.65)), url(${JSON.stringify(s.banner_image)})`;
    m.style.backgroundPosition = s.banner_position || "center";
  }
  if (s.updated) {
    let text = "最後更新：" + dateLabel(s.updated);
    if (s.update_note) text += "（" + s.update_note + "）";
    $("updated").textContent = text;
  }
}

/* ---------- 頁首標題：拆成一個一個字，才能逐字浮現與打光 ---------- */
function splitTitle() {
  const h = document.querySelector(".intro h1");
  if (!h) return;
  let i = 0;
  const wrap = (txt) => {
    const frag = document.createDocumentFragment();
    for (const ch of [...txt]) {
      const s = el("span", "ch", ch);
      s.style.setProperty("--i", i++);
      s.setAttribute("aria-hidden", "true");
      frag.append(s);
    }
    return frag;
  };
  [...h.childNodes].forEach((n) => {
    if (n.nodeType === 3) n.replaceWith(wrap(n.textContent));
    else if (n.nodeType === 1) { const t = n.textContent; n.textContent = ""; n.append(wrap(t)); }
  });
}

/* ---------- 深色模式 ---------- */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const b = $("themeToggle");
  b.textContent = theme === "dark" ? "☀ 淺色模式" : "☾ 深色模式";
  b.setAttribute("aria-pressed", String(theme === "dark"));
  try { localStorage.setItem("mj-theme", theme); } catch (e) {}
}

/* ---------- 圖片、放大檢視、YouTube ---------- */
// CSS 的 url() 會以樣式表（css 資料夾）為基準，所以先轉成完整網址，避免找不到 images/ 裡的圖片
function cssUrl(src) { return `url(${JSON.stringify(new URL(src, document.baseURI).href)})`; }

// 圖片展示：模糊背景 + 完整顯示，點一下放大
function buildShot(src, alt, extra) {
  const fig = el("div", "shot " + (extra || ""));
  const img = el("img");
  img.src = src; img.alt = alt; img.loading = "lazy"; img.decoding = "async";
  img.onerror = () => fig.remove(); // 圖片讀不到就隱藏，不顯示破圖
  fig.append(img);
  fig.tabIndex = 0;
  fig.setAttribute("role", "button");
  fig.setAttribute("aria-label", "放大圖片：" + alt);
  fig.addEventListener("click", (e) => { e.stopPropagation(); openLightbox(src, alt); });
  fig.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openLightbox(src, alt); }
  });
  return fig;
}
function openLightbox(src, alt) {
  const lb = $("lightbox");
  const img = lb.querySelector("img");
  img.src = src; img.alt = alt || "";
  lb.hidden = false;
  document.body.classList.add("noscroll");
}
function closeLightbox() {
  $("lightbox").hidden = true;
  document.body.classList.remove("noscroll");
}

// 接受完整網址（watch?v= / youtu.be / embed / shorts）或 11 碼影片 ID
function parseYouTube(v) {
  if (!v) return null;
  v = String(v).trim();
  const ok = (s) => /^[\w-]{11}$/.test(s || "");
  if (ok(v)) return { id: v, start: 0 };
  try {
    const u = new URL(v);
    let id = null;
    if (u.hostname.includes("youtu.be")) id = u.pathname.slice(1);
    else if (/^\/(embed|shorts|live)\//.test(u.pathname)) id = u.pathname.split("/")[2];
    else id = u.searchParams.get("v");
    const start = parseInt(u.searchParams.get("t") || u.searchParams.get("start") || "0", 10) || 0;
    return ok(id) ? { id, start } : null;
  } catch (e) { return null; }
}
// 先顯示縮圖，點了才載入影片（網頁比較快）；開始播放後會固定展開，避免收起來還在出聲音
function buildVideo(vid, li, label) {
  const box = el("div", "yt");
  const btn = el("button", "yt-play");
  btn.type = "button";
  btn.setAttribute("aria-label", "播放影片：" + label);
  btn.style.setProperty("--bg-img", cssUrl(`https://i.ytimg.com/vi/${vid.id}/hqdefault.jpg`));
  btn.append(el("span", "yt-icon"));
  btn.onclick = (e) => {
    e.stopPropagation();
    li.classList.add("open");
    li.querySelector(".title-btn").setAttribute("aria-expanded", "true");
    const f = document.createElement("iframe");
    f.src = `https://www.youtube-nocookie.com/embed/${vid.id}?autoplay=1&rel=0` + (vid.start ? `&start=${vid.start}` : "");
    f.title = label;
    f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    f.allowFullscreen = true;
    box.replaceChildren(f);
  };
  box.append(btn);
  return box;
}

/* ---------- 小圖示（時期用） ---------- */
// 內建圖示名稱。timeline.json 的時期可以用 "icon": "mic"；也可以填圖片路徑（images/icons/xxx.svg）或 emoji
const ICONS = {
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/>',
  group: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15.5 14.3c3 .3 5.5 2.6 5.5 5.7"/>',
  bowtie: '<path d="M12 12L4 7v10l8-5zM12 12l8-5v10l-8-5z"/><rect x="10.5" y="10.5" width="3" height="3" rx="1"/>',
  glove: '<path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11M10 11V4.5a1.5 1.5 0 0 1 3 0V11M13 11V5.5a1.5 1.5 0 0 1 3 0V12M16 12V8.5a1.5 1.5 0 0 1 3 0V15c0 3.3-2.7 6-6 6h-1.5c-2 0-3.3-1-4.5-2.7L4.7 14.7a1.6 1.6 0 0 1 2.6-1.9L7 12z"/>',
  fedora: '<path d="M3 16c0 1.7 4 3 9 3s9-1.3 9-3-4-2.5-9-2.5S3 14.3 3 16z"/><path d="M6.5 14c.3-4 1.5-8 5.5-8s5.2 4 5.5 8M7 12h10"/>',
  mask: '<path d="M4 6c5 2 11 2 16 0v6c0 4.5-3.6 8-8 8s-8-3.5-8-8V6z"/><path d="M8 11c1 .8 2 .8 3 0M13 11c1 .8 2 .8 3 0M9 16c1.7 1.2 4.3 1.2 6 0"/>',
  book: '<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/>',
  hourglass: '<path d="M6 3h12M6 21h12M7 3c0 5 5 5 5 9s-5 4-5 9M17 3c0 5-5 5-5 9s5 4 5 9"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>'
};
function iconEl(v) {
  if (!v) return null;
  const box = el("span", "ico");
  box.setAttribute("aria-hidden", "true");
  if (ICONS[v]) {
    box.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + ICONS[v] + "</svg>";
  } else if (/\.(svg|png|jpe?g|webp|gif)$/i.test(v) || /^https?:/.test(v)) {
    const img = el("img"); img.src = v; img.alt = ""; box.append(img);
  } else {
    box.textContent = v; // emoji 或單一文字
  }
  return box;
}

/* ---------- 時間軸 ---------- */
// 時期標記：時間軸上一個金色空心圓 + 名稱（不是大區塊）
function buildEra(era, count) {
  const li = el("li", "era-mark reveal");
  li.id = era.id;
  const collapsed = collapsedEras.has(era.id);
  if (collapsed) li.classList.add("collapsed");
  const btn = el("button", "era-btn");
  btn.type = "button";
  btn.setAttribute("aria-expanded", String(!collapsed));
  const ic = iconEl(era.icon);
  if (ic) btn.append(ic);
  btn.append(el("span", "era-zh", era.name_zh || era.name));
  if (era.name_zh) btn.append(el("i", "", era.name));
  btn.append(el("span", "yrs", era.years), el("span", "era-count", `${count} 筆`), el("span", "era-chev", "▾"));
  btn.onclick = () => setEraCollapsed(era.id, !collapsedEras.has(era.id));
  const name = el("div", "era-name");
  name.append(btn);
  li.append(name);
  return li;
}

// 時期收合／展開（點時期名稱）
function setEraCollapsed(id, on) {
  if (on) collapsedEras.add(id); else collapsedEras.delete(id);
  try { localStorage.setItem("mj-era-collapsed", JSON.stringify([...collapsedEras])); } catch (e) {}
  const g = document.querySelector(`.era-group[data-era="${id}"]`);
  const m = document.getElementById(id);
  if (g) g.classList.toggle("collapsed", on);
  if (m) {
    m.classList.toggle("collapsed", on);
    const b = m.querySelector(".era-btn");
    if (b) b.setAttribute("aria-expanded", String(!on));
  }
  setTimeout(updateCurrent, 350);
}

// 年份標記：只有年份改變時，才在時間軸上標一次（有年度代表照片的話，窄螢幕會在旁邊放縮圖）
function buildYear(y) {
  const li = el("li", "year-mark reveal");
  li.dataset.year = String(y);
  li.append(el("div", "ym", String(y)));
  const src = (DATA.year_images || {})[y];
  if (src) li.append(buildShot(src, `${y} 年代表照片`, "ym-shot"));
  return li;
}

// 一年一組：年份標記 + 該年的事件；有代表照片的話，寬螢幕會放在這一組的右邊
// cont = true 表示這一年是從上一個時期延續過來的，不再重複標年份
function buildYearGroup(y, cont) {
  const g = el("li", "year-group");
  const rows = el("ul", "yg-rows");
  if (!cont) rows.append(buildYear(y));
  g.append(rows);
  const src = cont ? null : (DATA.year_images || {})[y];
  if (src) {
    g.classList.add("has-photo");
    const f = el("figure", "yg-photo reveal");
    f.append(buildShot(src, `${y} 年代表照片`, "yg-shot"), el("figcaption", "yg-cap", String(y)));
    g.append(f);
  }
  return g;
}

function pill(key, cls) {
  const t = tagInfo(key);
  const s = el("span", cls, t.name_zh);
  setColor(s, t);
  return s;
}

function buildEvent(ev) {
  const cat = DATA.categories[ev.category] || { name_zh: ev.category, color: "#999" };
  const li = el("li", "ev reveal");
  setColor(li, cat);
  const label = ev.title_zh || ev.title;

  // 左側只顯示月日（年份已標在時間軸上）；所有日期字體大小一致
  const p = dateParts(ev.date);
  const t = el("time", p.m ? "date" : "date unknown");
  t.dateTime = ev.date;
  t.textContent = p.d ? `${p.m}月${p.d}日` : p.m ? `${p.m}月` : "日期未詳";

  // 主標題：中文為主；標籤（如「台灣」）顯示在標題旁
  const h3 = el("h3");
  const btn = el("button", "title-btn", label);
  btn.type = "button";
  btn.setAttribute("aria-expanded", "false");
  h3.append(btn);
  for (const k of ev.tags || []) h3.append(pill(k, "pill"));

  // 展開區順序：英文名稱 → 圖片 → 簡介 → YouTube 影片 → 分類／標籤／來源
  const wrap = el("div", "wrap");
  if (ev.title_zh && ev.title) wrap.append(el("p", "en", ev.title));
  if (ev.image) wrap.append(buildShot(ev.image, label));
  if (ev.summary) wrap.append(el("p", "summary", ev.summary));
  const vid = parseYouTube(ev.youtube);
  if (vid) wrap.append(buildVideo(vid, li, label));
  const meta = el("div", "meta");
  const tag = el("span", "tag", cat.name_zh);
  setColor(tag, cat);
  meta.append(tag);
  for (const k of ev.tags || []) meta.append(pill(k, "tag"));
  if (ev.source_url) {
    const a = el("a", "", ev.source ? "來源：" + ev.source : "來源連結");
    a.href = ev.source_url; a.target = "_blank"; a.rel = "noopener";
    meta.append(a);
  } else if (ev.source) {
    meta.append("來源：" + ev.source);
  }
  wrap.append(meta);
  const more = el("div", "more");
  more.append(wrap);

  // 滑鼠移上去＝預覽（只認真正的滑鼠，手機不會有「卡住的 hover」）；點標題列＝固定展開／收起
  li.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") li.classList.add("peek"); });
  li.addEventListener("pointerleave", () => li.classList.remove("peek"));
  li.addEventListener("click", (e) => {
    if (e.target.closest(".more") || e.target.closest("a")) return; // 點展開內容本身不收起
    btn.setAttribute("aria-expanded", li.classList.toggle("open"));
    setTimeout(updateCurrent, 320); // 展開／收起後，版面高度改變，重新判斷目前的年份
  });

  const body = el("div", "body");
  body.append(h3, more);
  li.append(t, body);
  return li;
}

function render() {
  const root = $("timeline");
  root.replaceChildren();
  const ul = el("ul", "events"); // 所有時期共用同一條時間軸
  let shown = 0;
  let prevYear = null;
  for (const era of DATA.eras) {
    const list = DATA.events
      .filter((e) => e.era === era.id && matches(e))
      .sort((a, b) => dateKey(a.date) - dateKey(b.date));
    navLinks[era.id].classList.toggle("off", !list.length);
    if (!list.length) continue;
    shown += list.length;
    const group = el("li", "era-group"); // 同一時期的事件放在一組，才能整段收合
    group.dataset.era = era.id;
    if (collapsedEras.has(era.id)) group.classList.add("collapsed");
    const items = el("ul", "era-items");
    let yg = null, ygRows = null; // 每個時期重新開始
    for (const ev of list) {
      const y = dateParts(ev.date).y;
      if (!yg || y !== prevYear) {
        yg = buildYearGroup(y, y === prevYear);
        ygRows = yg.querySelector(".yg-rows");
        items.append(yg);
      }
      prevYear = y;
      ygRows.append(buildEvent(ev));
    }
    group.append(items);
    ul.append(buildEra(era, list.length), group);
  }
  if (shown) root.append(ul);
  else root.append(el("p", "empty", "找不到符合的事件。試試其他關鍵字，或取消篩選。"));
  const n = activeCats.size + activeTags.size + (query ? 1 : 0);
  $("count").textContent = `顯示 ${shown} / ${DATA.events.length} 筆事件`;
  $("clear").hidden = !n;
  if (filterBtn) filterBtn.textContent = n ? `搜尋／篩選 · ${n}` : "搜尋／篩選";
  updateCurrent();
  startReveal();
}

// 捲動進場動畫：元素進入畫面時才淡入（使用者設定「減少動態效果」時不動畫）
function startReveal() {
  if (introOpen) return; // 進入時間軸之後才播放
  const items = document.querySelectorAll(".reveal");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (io) io.disconnect();
  if (reduce || !("IntersectionObserver" in window)) {
    items.forEach((i) => i.classList.add("in"));
    return;
  }
  // 往下滑、往上滑都會有進場動畫：進入畫面時淡入，完全離開畫面後重置，下次再進來又會播放一次
  io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.intersectionRatio >= 0.08) e.target.classList.add("in");
      else if (e.intersectionRatio === 0) e.target.classList.remove("in");
    }
  }, { rootMargin: "0px 0px -6% 0px", threshold: [0, 0.08] });
  items.forEach((i) => io.observe(i));
}


// 捲動時：導覽標示目前時期，右側換成目前年份的照片
function updateCurrent() {
  let curEra = null;
  for (const m of document.querySelectorAll(".era-mark")) {
    if (m.getBoundingClientRect().top < window.innerHeight * 0.4) curEra = m.id;
    else break;
  }
  for (const [id, a] of Object.entries(navLinks)) a.classList.toggle("cur", id === curEra);
}
window.addEventListener("scroll", () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => { ticking = false; updateCurrent(); });
}, { passive: true });

/* ---------- 左側選單 ---------- */
// 時期、分類、標籤：點標題可垂直收合／展開（會記住你的選擇）
function setupGroups() {
  document.querySelectorAll(".group[data-key]").forEach((g) => {
    const key = "mj-sec-" + g.dataset.key;
    const btn = g.querySelector(".lbl-btn");
    let saved = null;
    try { saved = localStorage.getItem(key); } catch (e) {}
    const apply = (collapsed) => {
      g.classList.toggle("collapsed", collapsed);
      btn.setAttribute("aria-expanded", String(!collapsed));
    };
    apply(saved === "1");
    btn.onclick = () => {
      const collapsed = !g.classList.contains("collapsed");
      apply(collapsed);
      try { localStorage.setItem(key, collapsed ? "1" : "0"); } catch (e) {}
    };
  });
}

// 手機：搜尋／篩選面板
function togglePanel(open) {
  const on = open === undefined ? !document.body.classList.contains("panel-open") : open;
  if (on) { // 先把時期按鈕列捲到最上方，面板才會剛好出現在它下面
    const top = $("eraNav").getBoundingClientRect().top;
    if (top > 1) window.scrollTo({ top: top + window.scrollY, behavior: "auto" });
  }
  document.body.classList.toggle("panel-open", on);
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { closeLightbox(); togglePanel(false); }
});

function setBarHeight() {
  document.documentElement.style.setProperty("--bar-h", $("eraNav").offsetHeight + "px");
}

// 建立一組篩選按鈕（分類或標籤）
function buildChips(containerId, items, activeSet) {
  const box = $(containerId);
  for (const [key, info] of Object.entries(items)) {
    const b = el("button", "chip", info.name_zh);
    b.type = "button";
    setColor(b, info);
    b.setAttribute("aria-pressed", "false");
    b.onclick = () => {
      activeSet.has(key) ? activeSet.delete(key) : activeSet.add(key);
      b.classList.toggle("on", activeSet.has(key));
      b.setAttribute("aria-pressed", activeSet.has(key));
      render();
    };
    allChips.push(b);
    box.append(b);
  }
}

function buildControls() {
  const nav = $("eraNav");
  filterBtn = el("button", "eras-filter", "搜尋／篩選");
  filterBtn.type = "button";
  filterBtn.onclick = () => togglePanel();
  nav.append(filterBtn);
  for (const era of DATA.eras) {
    const a = el("a");
    const ic = iconEl(era.icon);
    if (ic) a.append(ic);
    const t = el("span", "era-t", era.name_zh || era.name);
    t.append(el("small", "", era.years));
    a.append(t);
    a.href = "#" + era.id;
    a.addEventListener("click", () => { togglePanel(false); if (collapsedEras.has(era.id)) setEraCollapsed(era.id, false); });
    nav.append(a);
    navLinks[era.id] = a;
  }
  buildChips("catChips", DATA.categories, activeCats);
  if (DATA.tags && Object.keys(DATA.tags).length) buildChips("tagChips", DATA.tags, activeTags);
  else $("tagGroup").hidden = true;

  $("search").addEventListener("input", (e) => { query = e.target.value.trim().toLowerCase(); render(); });
  $("clear").onclick = () => {
    activeCats.clear(); activeTags.clear(); query = ""; $("search").value = "";
    allChips.forEach((b) => { b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); });
    render();
  };
  $("panelClose").onclick = () => togglePanel(false);
  setupGroups();
  setBarHeight();
  window.addEventListener("resize", setBarHeight);
}

function setupYearPhotos() {
  if (Object.keys(DATA.year_images || {}).length) document.querySelector(".layout").classList.add("has-yp");
}

/* ---------- 進站畫面：按「進入時間軸」才會看到時間線 ---------- */
function closeIntroNow() {
  introOpen = false;
  const i = $("intro");
  if (i) i.hidden = true;
  document.body.classList.remove("intro-open");
}
function enterSite() {
  const intro = $("intro");
  introOpen = false;
  document.body.classList.remove("intro-open");
  intro.classList.add("leaving");
  startReveal();     // 進站畫面淡出的同時，時間軸開始進場
  updateCurrent();
  setTimeout(() => { intro.hidden = true; }, 950);
  const m = document.querySelector("main");
  m.setAttribute("tabindex", "-1");
  m.focus({ preventScroll: true });
}
function setupIntro() {
  if (!$("intro")) { introOpen = false; return; }
  if (location.hash) { closeIntroNow(); return; } // 從時期連結（網址帶 #）進來，就直接看時間軸
  document.body.classList.add("intro-open");
  $("enterBtn").addEventListener("click", enterSite);
  $("enterBtn").focus({ preventScroll: true });
}

async function init() {
  setupIntro();
  applyTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  $("themeToggle").onclick = () =>
    applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  $("lightbox").addEventListener("click", closeLightbox);
  try {
    const res = await fetch("data/timeline.json");
    if (!res.ok) throw new Error("HTTP " + res.status);
    DATA = await res.json();
  } catch (err) {
    const box = el("div", "err");
    box.append(el("p", "", "無法讀取 data/timeline.json。"),
      el("p", "", "可能原因：1) 直接雙擊開啟 index.html（請改用本機伺服器）；2) JSON 格式有誤（常見是漏掉逗號或引號）。錯誤訊息：" + err.message));
    $("timeline").append(box);
    return;
  }
  applySite();
  setupYearPhotos();
  buildControls();
  render();
  setBarHeight();
}
splitTitle();
init();
