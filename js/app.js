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
let curYear = null;           // 目前捲到的年份（右側年度照片用）
let ypSrc = "";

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
    const m = $("mast");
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

/* ---------- 深色模式 ---------- */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const b = $("themeToggle");
  b.textContent = theme === "dark" ? "☀ 淺色模式" : "☾ 深色模式";
  b.setAttribute("aria-pressed", String(theme === "dark"));
  try { localStorage.setItem("mj-theme", theme); } catch (e) {}
}

/* ---------- 圖片、放大檢視、YouTube ---------- */
// 圖片展示：模糊背景 + 完整顯示，點一下放大
function buildShot(src, alt, extra) {
  const fig = el("div", "shot " + (extra || ""));
  fig.style.setProperty("--bg-img", `url(${JSON.stringify(src)})`);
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
  btn.style.setProperty("--bg-img", `url("https://i.ytimg.com/vi/${vid.id}/hqdefault.jpg")`);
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

/* ---------- 時間軸 ---------- */
// 時期標記：時間軸上一個金色空心圓 + 名稱（不是大區塊）
function buildEra(era) {
  const li = el("li", "era-mark reveal");
  li.id = era.id;
  const name = el("div", "era-name", era.name_zh || era.name);
  if (era.name_zh) name.append(el("i", "", era.name));
  name.append(el("span", "yrs", era.years));
  li.append(name);
  return li;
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
  curYear = null;
  for (const era of DATA.eras) {
    const list = DATA.events
      .filter((e) => e.era === era.id && matches(e))
      .sort((a, b) => dateKey(a.date) - dateKey(b.date));
    navLinks[era.id].classList.toggle("off", !list.length);
    if (!list.length) continue;
    shown += list.length;
    ul.append(buildEra(era));
    for (const ev of list) {
      const y = dateParts(ev.date).y;
      if (y !== prevYear) { ul.append(buildYear(y)); prevYear = y; }
      ul.append(buildEvent(ev));
    }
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
  const items = document.querySelectorAll(".reveal");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (io) io.disconnect();
  if (reduce || !("IntersectionObserver" in window)) {
    items.forEach((i) => i.classList.add("in"));
    return;
  }
  io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("in");
      io.unobserve(e.target);
    }
  }, { rootMargin: "0px 0px -6% 0px", threshold: 0.08 });
  items.forEach((i) => io.observe(i));
}

// 右側年度代表照片：換成目前捲到的那一年
function showYear(y) {
  if (y === curYear) return;
  curYear = y;
  const yp = $("yp");
  if (yp.hidden) return;
  const src = (DATA.year_images || {})[y];
  if (!src) { yp.classList.add("empty"); return; }
  ypSrc = src;
  const shot = yp.querySelector(".shot");
  shot.style.setProperty("--bg-img", `url(${JSON.stringify(src)})`);
  const img = shot.querySelector("img");
  img.alt = `${y} 年代表照片`;
  img.src = src;
  yp.querySelector(".yp-y").textContent = y;
  yp.classList.remove("empty");
}

// 捲動時：導覽標示目前時期，右側換成目前年份的照片
function updateCurrent() {
  let curEra = null;
  for (const m of document.querySelectorAll(".era-mark")) {
    if (m.getBoundingClientRect().top < window.innerHeight * 0.4) curEra = m.id;
    else break;
  }
  for (const [id, a] of Object.entries(navLinks)) a.classList.toggle("cur", id === curEra);

  const marks = document.querySelectorAll(".year-mark");
  let y = marks.length ? marks[0].dataset.year : null;
  for (const m of marks) {
    if (m.getBoundingClientRect().top < window.innerHeight * 0.4) y = m.dataset.year;
    else break;
  }
  if (y !== null) showYear(y);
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
    const a = el("a", "", era.name_zh || era.name);
    a.append(el("small", "", era.years));
    a.href = "#" + era.id;
    a.addEventListener("click", () => togglePanel(false));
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

// 右側年度照片：有填 year_images 才啟用
function setupYearPhotos() {
  if (!Object.keys(DATA.year_images || {}).length) return;
  const yp = $("yp");
  yp.hidden = false;
  document.querySelector(".layout").classList.add("has-yp");
  const shot = yp.querySelector(".shot");
  shot.querySelector("img").onerror = () => yp.classList.add("empty");
  shot.addEventListener("click", () => ypSrc && openLightbox(ypSrc, curYear + " 年代表照片"));
}

async function init() {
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
init();
