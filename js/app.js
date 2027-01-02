/* ---------- 抵銷 App 內建瀏覽器／WebView 的字體放大 ----------
   部分瀏覽器會依系統或 App 的字級設定把網頁文字放大（CSS 擋不住），造成跑版。
   做法：量一下 20px 實際變成多少，放大了就把根字級等比例調小（全站字級都用 rem，會一起還原）。 */
function fixTextZoom() {
  const root = document.documentElement;
  root.style.fontSize = "";
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;font-size:20px";
  document.body.append(probe);
  const size = () => parseFloat(getComputedStyle(probe).fontSize);
  const ratio = size() / 20;
  if (ratio > 1.01) {
    const want = parseFloat(getComputedStyle(root).fontSize) / ratio; // 原本設計的根字級
    let px = want / ratio;
    root.style.fontSize = `${px}px`;
    probe.style.fontSize = "1rem";
    const got = size(); // 再量一次，不同瀏覽器的 rem 算法不同時做修正
    if (got > 0 && Math.abs(got - want) > 0.3) root.style.fontSize = `${px * want / got}px`;
  }
  probe.remove();
}
fixTextZoom();
let zoomWidth = window.innerWidth;
window.addEventListener("resize", () => { // 只有寬度改變（轉向、分割畫面）才重算
  if (window.innerWidth !== zoomWidth) { zoomWidth = window.innerWidth; fixTextZoom(); }
});

// 網站程式：讀取 data/timeline.json，產生時間軸、篩選與搜尋。一般情況不需要修改此檔。
let DATA = null;
const activeTags = new Set(); // 目前選取的標籤（空 = 全部；多選時符合任一個即顯示）
const allChips = [];          // 所有篩選按鈕（清除用）
const navLinks = {};          // era id -> 導覽連結
let query = "";
let ticking = false;
let io = null;                // 捲動進場動畫的觀察器
let filterBtn = null;         // 手機版「搜尋／篩選」按鈕
let eraBtn = null, eraLabel = null, eraBtnIcon = null, eraBtnId = null; // 手機版「時期」下拉選單按鈕與其文字
const eraName = {};           // era id -> 名稱
const collapsedEras = new Set(); // 已收合的時期（會記住）
try { JSON.parse(localStorage.getItem("mj-era-collapsed") || "[]").forEach((x) => collapsedEras.add(x)); } catch (e) {}

let introOpen = true;          // 還在進站畫面時，先不播放時間軸的進場動畫
let tlReady = false;          // 時間軸已經切換到畫面上（此時才開始播放捲動進場動畫）
let dataDone;                 // 資料讀完（或讀取失敗）時呼叫，進入動畫會等它
const dataReady = new Promise((r) => { dataDone = r; });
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

/* ---------- 時期（eras）的日期定義 ----------
   每個時期在 JSON 裡用 start／end 定義精確的日期範圍（格式同事件："1979" / "1979-08" / "1979-08-10"）。
   - start：時期開始日（含）。只寫年份 = 該年 1/1；只寫年月 = 該月 1 日。
   - end：時期結束日（含）。只寫年份 = 該年 12/31；只寫年月 = 該月最後一天。不寫（或 "present"）= 持續到現在。
   畫面上只顯示年份（例如「1979–1984」、「1996–今」）；有 start 的時期，舊的 years 文字欄位就不再使用。
   事件可以不寫 era，程式會依事件日期自動歸到對應的時期；有寫 era 時以 era 為準（例如逝世後的紀念事件要歸在最後一個時期）。
   事件如果只寫年份或年月，歸屬時以該年／該月的第一天計算。 */
function eraBound(d, isEnd) {
  if (d === undefined || d === null || d === "" || d === "present" || d === "now") return isEnd ? Infinity : -Infinity;
  const p = dateParts(d);
  return p.y * 10000 + (p.m || (isEnd ? 12 : 1)) * 100 + (p.d || (isEnd ? 31 : 1));
}
function eraYearsLabel(era) {
  const y1 = dateParts(era.start).y;
  const open = era.end === undefined || era.end === null || era.end === "" || era.end === "present" || era.end === "now";
  if (open) return `${y1}–今`;
  const y2 = dateParts(era.end).y;
  return y1 === y2 ? `${y1}` : `${y1}–${y2}`;
}
function normalizeEras() {
  const eras = DATA.eras || [];
  for (const era of eras) {
    if (era.start === undefined) continue; // 沒有 start 的舊格式：照舊使用 years 文字，不做日期判斷
    era._lo = eraBound(era.start, false);
    era._hi = eraBound(era.end, true);
    era.years = eraYearsLabel(era);
    if (era._lo > era._hi) console.warn(`[時期] ${era.id} 的 start 晚於 end`);
  }
  // 依 start 由早到晚排好，JSON 裡 eras 的順序不用管（沒有 start 的維持原位）
  if (eras.every((e) => e.start !== undefined)) eras.sort((a, b) => a._lo - b._lo);
  // 檢查：時期之間不該重疊
  for (let i = 0; i < eras.length; i++) for (let k = i + 1; k < eras.length; k++) {
    const a = eras[i], b = eras[k];
    if (a._lo !== undefined && b._lo !== undefined && a._lo <= b._hi && b._lo <= a._hi) console.warn(`[時期] ${a.id} 與 ${b.id} 的日期範圍重疊`);
  }
  const byId = Object.fromEntries(eras.map((e) => [e.id, e]));
  (DATA.events || []).forEach((ev, i) => { ev._i = i; }); // 事件編號，「歷史上的今天」跳到時間軸上的事件時用
  for (const ev of DATA.events || []) {
    const key = eraBound(ev.date, false);
    // 早於第一個時期開始日的事件：不屬於任何時期，但仍顯示在時間軸最前面
    ev._pre = !!eras.length && eras[0]._lo !== undefined && key < eras[0]._lo;
    if (ev._pre) {
      ev._era = null;
    } else if (ev.era) {
      ev._era = ev.era;
      const e = byId[ev.era];
      if (!e) console.warn(`[事件] ${ev.id || ev.title_zh || ev.date} 的 era「${ev.era}」不存在`);
      else if (e._lo !== undefined && (key < e._lo || key > e._hi)) console.warn(`[事件] ${ev.id || ev.title_zh || ev.date}（${ev.date}）不在時期 ${ev.era} 的日期範圍內`);
    } else {
      const e = eras.find((x) => x._lo !== undefined && key >= x._lo && key <= x._hi);
      ev._era = e ? e.id : null;
      if (!e) console.warn(`[事件] ${ev.id || ev.title_zh || ev.date}（${ev.date}）沒有對應的時期`);
    }
  }
}

function tagInfo(key) {
  return { name_zh: key, color: "#999", ...(DATA.tags && DATA.tags[key]) };
}
// JSON 的 tags 是陣列，轉成「key -> 標籤資料」方便查找（key 依序取 id / key / name_zh / name）
function normalizeTags() {
  if (!Array.isArray(DATA.tags)) return;
  DATA.tags = Object.fromEntries(DATA.tags.map((t) => {
    if (typeof t === "string") return [t, { name_zh: t }];
    const key = t.id || t.key || t.name_zh || t.name;
    return [key, { ...t, name_zh: t.name_zh || t.name || key }];
  }));
}
// 設定顏色：淺色用 color，深色模式用 color_dark（沒填就沿用 color）
function setColor(node, info) {
  node.style.setProperty("--c-l", info.color);
  if (info.color_dark) node.style.setProperty("--c-d", info.color_dark);
}

function matches(ev) {
  const tags = ev.tags || [];
  if (activeTags.size && !tags.some((t) => activeTags.has(t))) return false;
  if (!query) return true;
  const text = [ev.title_zh, ev.title, ev.summary, ev.source, dateLabel(ev.date), ev.date,
    ...tags.map((t) => tagInfo(t).name_zh)].join(" ").toLowerCase();
  return text.includes(query);
}

// 網站設定：頁首照片、最後更新日期（來自 timeline.json 的 "site"）
function applySite() {
  const s = DATA.site || {};
  if ($("intro")) collectPhotos().then(warpSetPhotos);
  if (s.updated) {
    let text = "最後更新：" + dateLabel(s.updated);
    if (s.update_note) text += "（" + s.update_note + "）";
    $("updated").textContent = text;
  }
}

/* ---------- 深色模式 ---------- */
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const b = $("themeToggle");
  b.textContent = "";
  b.append(el("span", "ti", theme === "dark" ? "☀" : "☾"), document.createTextNode(theme === "dark" ? " 淺色模式" : " 深色模式"));
  b.setAttribute("aria-pressed", String(theme === "dark"));
  try { localStorage.setItem("mj-theme", theme); } catch (e) {}
}
function applyTheme(theme) { setTheme(theme); } // 載入時直接套用，不播動畫

/* 日夜轉換動畫：從切換按鈕的位置，像日出／日落一樣，新的主題以圓形向外擴散蓋過整個畫面。
   使用瀏覽器的 View Transitions；不支援的瀏覽器改成短暫的顏色漸變。使用者設定「減少動態效果」時不播動畫。 */
function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  const b = $("themeToggle");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const swap = () => { b.classList.remove("swap"); void b.offsetWidth; setTheme(next); b.classList.add("swap"); };
  if (reduce) { setTheme(next); return; }
  if (!document.startViewTransition) {
    const root = document.documentElement;
    root.classList.add("theme-anim");
    swap();
    setTimeout(() => root.classList.remove("theme-anim"), 800);
    return;
  }
  const r = b.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(swap);
  vt.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 900, easing: "cubic-bezier(.45,0,.2,1)", pseudoElement: "::view-transition-new(root)" });
  }).catch(() => {});
}

/* ---------- 圖片、放大檢視、YouTube ---------- */
// CSS 的 url() 會以樣式表（css 資料夾）為基準，所以先轉成完整網址，避免找不到 images/ 裡的圖片
function cssUrl(src) { return `url(${JSON.stringify(new URL(src, document.baseURI).href)})`; }

// 圖片展示：模糊背景 + 完整顯示，點一下放大
function buildShot(src, alt, extra, defer) { // defer：先不下載，等事件展開時才載入
  const fig = el("div", "shot " + (extra || ""));
  const img = el("img");
  img.alt = alt; img.decoding = "async";
  if (defer) { img.dataset.src = src; fig.classList.add("loading"); }
  else { img.loading = "lazy"; img.src = src; }
  // 寬螢幕的年度照片：照片讀得到才顯示年份文字
  img.onload = () => { fig.classList.remove("loading"); const box = fig.closest(".yg-photo"); if (box) box.classList.add("ok"); };
  // 圖片讀不到就隱藏，不顯示破圖；年度照片要連同年份文字一起拿掉
  img.onerror = () => {
    const box = fig.closest(".yg-photo");
    if (!box) { fig.remove(); return; }
    box.parentElement.classList.remove("has-photo");
    box.remove();
  };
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

// 接受完整網址（watch?v= / youtu.be / embed / shorts / live）或 11 碼影片 ID。
// 沒寫 https://、前後夾了文字或括號、網址帶 ?si= 之類的參數也可以
function parseYouTube(v) {
  if (!v) return null;
  v = String(v).trim();
  const ok = (s) => /^[\w-]{11}$/.test(s || "");
  if (ok(v)) return { id: v, start: 0 };
  // 從字串裡抓出 YouTube 網址（只取網址可用的字元，後面黏著的中文或符號會自動排除）
  const m = /(?:https?:\/\/)?(?:[\w-]+\.)*(?:youtu\.be|youtube\.com|youtube-nocookie\.com)\/[\w\-.~%\/?=&#+]*/i.exec(v);
  if (!m) return null;
  try {
    const u = new URL(/^https?:/i.test(m[0]) ? m[0] : "https://" + m[0]);
    const path = u.pathname.split("/").filter(Boolean);
    let id;
    if (/(^|\.)youtu\.be$/i.test(u.hostname)) id = path[0];
    else if (/^(embed|shorts|live)$/.test(path[0])) id = path[1];
    else id = u.searchParams.get("v");
    // 起始時間：90、90s、1m30s、1h2m3s 都可以
    const t = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(u.searchParams.get("t") || u.searchParams.get("start") || "");
    const start = t ? (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0) : 0;
    return ok(id) ? { id, start } : null;
  } catch (e) { return null; }
}
// 先顯示縮圖，點了才載入影片（網頁比較快）；開始播放後會固定展開，避免收起來還在出聲音
function buildVideo(vid, li, label) {
  const box = el("div", "yt");
  const btn = el("button", "yt-play");
  btn.type = "button";
  btn.setAttribute("aria-label", "播放影片：" + label);
  btn.dataset.bg = `https://i.ytimg.com/vi/${vid.id}/hqdefault.jpg`; // 縮圖也等事件展開時才載入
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

// 事件第一次展開（或滑鼠預覽）時，才下載裡面的圖片和影片縮圖
function loadEventMedia(li) {
  for (const img of li.querySelectorAll("img[data-src]")) { img.src = img.dataset.src; delete img.dataset.src; }
  for (const btn of li.querySelectorAll(".yt-play[data-bg]")) { btn.style.setProperty("--bg-img", cssUrl(btn.dataset.bg)); delete btn.dataset.bg; }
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
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  blood: '<path d="M12 3c3.6 4.3 6.2 7.7 6.2 11.2a6.2 6.2 0 0 1-12.4 0C5.8 10.7 8.4 7.3 12 3z"/><path d="M9.2 14.6a3 3 0 0 0 2.2 2.9"/>'
};
function iconEl(v) {
  if (!v) return null;
  const box = el("span", "ico");
  box.setAttribute("aria-hidden", "true");
  if (ICONS[v]) {
    box.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + ICONS[v] + "</svg>";
  } else if (/\.(svg|png|webp)$/i.test(v) && !/^https?:/.test(v)) {
    // 單色透明圖：只取形狀，顏色跟著文字（淺色／深色／滑過都自動換）
    const shape = el("span", "ico-mask");
    const url = 'url("' + encodeURI(v) + '")';
    shape.style.webkitMaskImage = url; shape.style.maskImage = url;
    box.append(shape);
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
  const ic = iconEl(era.bg || era.icon);
  if (ic && /blood|botdf/i.test(`${era.id} ${era.name} ${era.name_zh || ""}`)) ic.classList.add("ico-blood");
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

const PEEK_DELAY = 500; // 滑鼠停留多久（毫秒）才展開預覽
function buildEvent(ev) {
  const li = el("li", "ev");
  li.dataset.ev = ev._i;
  setColor(li, tagInfo((ev.tags || [])[0]));
  const label = ev.title_zh || ev.title;

  // 左側只顯示月日（年份已標在時間軸上）；所有日期字體大小一致
  const p = dateParts(ev.date);
  const t = el("time", p.m ? "date" : "date unknown");
  t.dateTime = ev.date;
  t.textContent = p.d ? `${p.m}月${p.d}日` : p.m ? `${p.m}月` : "日期未詳";

  // 主標題：中文為主；標籤（如「台灣」）顯示在標題旁
  const h3 = el("h3");
  // 用 span 當按鈕，文字才能自然換行；標題最後幾個字和 ＋ 號綁在一起。標籤放不下時自己換到下一行
  const btn = el("span", "title-btn");
  btn.setAttribute("role", "button");
  btn.tabIndex = 0;
  btn.setAttribute("aria-expanded", "false");
  btn.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); btn.click(); } };
  const tail = (label.match(/([A-Za-z0-9'’.\-]+[〉》」』）)]*|.{1,2}[〉》」』）)]*)$/u) || [label])[0];
  const keep = el("span", "nw", tail);
  keep.append(el("span", "sign"));
  const tags = (ev.tags || []).map((k) => pill(k, "pill"));
  btn.append(label.slice(0, label.length - tail.length), keep);
  if (tags.length) { // 標籤包成一組：放不下時整組一起換到下一行
    const group = el("span", "tags");
    group.append(...tags.flatMap((t) => [el("wbr"), t]));
    btn.append(el("wbr"), group);
  }
  h3.append(btn);

  // 展開區順序：英文名稱 → 圖片 → 簡介 → YouTube 影片 → 來源
  const wrap = el("div", "wrap");
  if (ev.title_zh && ev.title) wrap.append(el("p", "en", ev.title));
  if (ev.image) wrap.append(buildShot(ev.image, label, "", true));
  if (ev.summary) wrap.append(el("p", "summary", ev.summary));
  const vid = parseYouTube(ev.youtube);
  if (vid) wrap.append(buildVideo(vid, li, label));
  const meta = el("div", "meta");
  if (ev.source_url) {
    const a = el("a", "", ev.source ? "來源：" + ev.source : "來源連結");
    a.href = ev.source_url; a.target = "_blank"; a.rel = "noopener";
    meta.append(a);
  } else if (ev.source) {
    meta.append("來源：" + ev.source);
  }
  if (meta.hasChildNodes()) wrap.append(meta); // 沒有來源就不留空白列
  const more = el("div", "more");
  more.append(wrap);

  // 滑鼠移上去＝預覽（只認真正的滑鼠，手機不會有「卡住的 hover」）；點標題列＝固定展開／收起
  let peekTimer = 0;
  li.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "mouse") return;
    peekTimer = setTimeout(() => { loadEventMedia(li); li.classList.add("peek"); }, PEEK_DELAY);
  });
  li.addEventListener("pointerleave", () => { clearTimeout(peekTimer); li.classList.remove("peek"); });
  li.addEventListener("click", (e) => {
    if (e.target.closest(".more") || e.target.closest("a")) return; // 點展開內容本身不收起
    if (e.target.closest(".title-btn") && String(window.getSelection())) return; // 正在選取標題文字：不展開／收起
    loadEventMedia(li);
    btn.setAttribute("aria-expanded", li.classList.toggle("open"));
    setTimeout(updateCurrent, 320); // 展開／收起後，版面高度改變，重新判斷目前的年份
  });

  const body = el("div", "body");
  body.append(h3, more);
  li.append(t, body);
  return li;
}

// 事件很多時，讓瀏覽器略過畫面外的事件（展開、收合才不會卡）。
// 先量好每一則的實際高度當佔位，捲動位置、滑塊與跳轉才不會因為估計值而偏掉
let sizeTimer = 0, sizedWidth = 0;
function queueSizeEvents() { clearTimeout(sizeTimer); sizeTimer = setTimeout(sizeEvents, 200); }
function sizeEvents() {
  const root = $("timeline");
  root.classList.remove("cv");
  const list = [...root.querySelectorAll(".ev:not(.open)")];
  if (!list.length) return;
  const cs = getComputedStyle(list[0]);
  const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const heights = list.map((li) => li.offsetHeight); // 先全部量完再寫入，只需要排版一次
  list.forEach((li, i) => { if (heights[i]) li.style.containIntrinsicSize = `auto ${heights[i] - pad}px`; });
  sizedWidth = root.clientWidth;
  root.classList.add("cv");
}
// 時間軸寬度或字型改變，高度會跟著變，重新量（手機網址列收合只改高度，不用重量）
if (window.ResizeObserver && $("timeline")) new ResizeObserver(() => { if ($("timeline").clientWidth !== sizedWidth) queueSizeEvents(); }).observe($("timeline"));
if (document.fonts && document.fonts.ready) document.fonts.ready.then(queueSizeEvents);
if (document.fonts) document.fonts.addEventListener("loadingdone", queueSizeEvents); // 中文字型是分批下載的

function render() {
  document.body.classList.toggle("tag-filtering", activeTags.size > 0); // 篩選標籤時收起頂部區塊
  if (SC.box) scrubInvalidate(); // 內容換了，進度條要重新量
  const root = $("timeline");
  root.classList.remove("cv");
  root.replaceChildren();
  queueSizeEvents();
  const ul = el("ul", "events"); // 所有時期共用同一條時間軸
  let shown = 0;
  let prevYear = null;
  // 第一個時期之前的事件：沒有時期標題，直接排在時間軸最前面
  const pre = DATA.events
    .filter((e) => e._pre && matches(e))
    .sort((a, b) => dateKey(a.date) - dateKey(b.date));
  if (pre.length) {
    shown += pre.length;
    const group = el("li", "era-group");
    const items = el("ul", "era-items");
    let yg = null, ygRows = null;
    for (const ev of pre) {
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
    ul.append(group);
  }
  for (const era of DATA.eras) {
    const list = DATA.events
      .filter((e) => e._era === era.id && matches(e))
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
  const n = activeTags.size + (query ? 1 : 0);
  $("count").textContent = `顯示 ${shown} / ${DATA.events.length} 筆事件`;
  $("clear").hidden = !n;
  if (filterBtn) filterBtn.textContent = n ? `搜尋／篩選 · ${n}` : "搜尋／篩選";
  updateCurrent();
  startReveal();
}

// 捲動進場動畫：元素進入畫面時才淡入（使用者設定「減少動態效果」時不動畫）
function startReveal() {
  if (!tlReady) return; // 時間軸真的出現在畫面上之後才播放（資料晚到、進站畫面還蓋著時不能先播）
  const items = document.querySelectorAll(".reveal");
  if (io) io.disconnect(); // 進場動畫一律播放，不受系統「減少動態效果」影響
  if (!("IntersectionObserver" in window)) {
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
// 背景浮水印：淡淡顯示目前捲到的時期 icon
// 各時期的放大倍率（沒列到的是 1）：用時期名稱比對，想調大小改後面的數字
const ERA_BG_SCALE = [
  [/jacksons/i, 1.4],
  [/thriller/i, 1.5],
  [/dangerous/i, 1.6],
  [/blood|botdf/i, 2.1],
  [/晚年/, 1, 1.9], // 第三個數字是手機版倍率（沒填就跟電腦版一樣）
];
let eraBgId = null, eraBgTimer = 0;
let eraBgWarm = false;
function preloadEraBg() { // 先在背景把各時期的圖抓下來，切換時比較不會空白
  if (eraBgWarm || !DATA || !DATA.eras) return;
  eraBgWarm = true;
  for (const e of DATA.eras) {
    const src = e.bg || e.icon;
    if (src && /\.(svg|png|jpe?g|webp|gif)$/i.test(src)) new Image().src = src;
  }
}
function setEraBg(id) {
  if (id === eraBgId) return;
  preloadEraBg();
  eraBgId = id;
  clearTimeout(eraBgTimer);
  // 一離開時期就淡出舊圖；新圖還沒載好之前保持空白（各自一層，iPad 的 Safari 才不會略過動畫）
  for (const old of document.querySelectorAll(".era-bg")) {
    const from = getComputedStyle(old).opacity;
    old.classList.remove("on");
    if (!old.animate) { old.remove(); continue; }
    old.animate([{ opacity: from }, { opacity: 0 }], { duration: 350, easing: "ease" }).onfinish = () => old.remove();
  }
  eraBgTimer = setTimeout(async () => { // 快速跳轉途中經過的時期不換，停下來才換
    const era = (DATA.eras || []).find((e) => e.id === id);
    const src = era && (era.bg || era.icon); // 有填 "bg" 就用它當背景，沒填就用 icon
    if (src && /\.(svg|png|jpe?g|webp|gif)$/i.test(src)) { // 圖片先載好再淡入，才不會中途突然跳出來
      const img = new Image();
      img.src = src;
      try { await img.decode(); } catch (e) {}
      if (id !== eraBgId) return; // 載入期間又換了時期
    }
    const ic = src && iconEl(src);
    if (!ic) return;
    const layer = el("div", "era-bg on");
    layer.setAttribute("aria-hidden", "true");
    const hit = ERA_BG_SCALE.find(([re]) => re.test(`${era.id} ${era.name} ${era.name_zh || ""}`));
    layer.style.setProperty("--s", hit ? hit[1] : 1);
    layer.style.setProperty("--sm", hit ? hit[2] || hit[1] : 1);
    layer.append(ic);
    document.body.append(layer);
    if (layer.animate) layer.animate([{ opacity: 0 }, { opacity: getComputedStyle(layer).opacity }], { duration: 600, easing: "ease" });
  }, 150);
}
function updateCurrent() {
  let curEra = null;
  for (const m of document.querySelectorAll(".era-mark")) {
    if (m.getBoundingClientRect().top < window.innerHeight * 0.4) curEra = m.id;
    else break;
  }
  for (const [id, a] of Object.entries(navLinks)) a.classList.toggle("cur", id === curEra);
  setEraBg(curEra);
  if (eraLabel) eraLabel.textContent = curEra && eraName[curEra] ? "時期：" + eraName[curEra] : "選擇時期";
  if (eraBtnIcon && curEra !== eraBtnId) { // 手機版時期按鈕的 icon：換時期時才更換
    eraBtnId = curEra;
    const era = (DATA.eras || []).find((e) => e.id === curEra);
    const ic = era && iconEl(era.icon);
    if (ic && /blood|botdf/i.test(`${era.id} ${era.name} ${era.name_zh || ""}`)) ic.classList.add("ico-blood");
    eraBtnIcon.replaceChildren(...(ic ? [ic] : []));
  }
}
window.addEventListener("scroll", () => {
  if (ticking || SC.drag) return;
  ticking = true;
  requestAnimationFrame(() => { ticking = false; updateCurrent(); });
}, { passive: true });

/* ---------- 左側選單 ---------- */
// 時期、標籤：點標題可垂直收合／展開（會記住你的選擇）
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
function barToTop() { // 先把上方的按鈕列捲到最上方，面板／選單才會剛好出現在它下面
  const top = $("eraNav").getBoundingClientRect().top;
  if (top > 1) window.scrollTo({ top: top + window.scrollY, behavior: "auto" });
}
function togglePanel(open) {
  const on = open === undefined ? !document.body.classList.contains("panel-open") : open;
  if (on) { barToTop(); toggleEraList(false); }
  document.body.classList.toggle("panel-open", on);
}
// 手機：時期下拉選單（和搜尋／篩選面板不會同時開著）
function toggleEraList(open) {
  const on = open === undefined ? !document.body.classList.contains("era-open") : open;
  if (on) { barToTop(); document.body.classList.remove("panel-open"); }
  document.body.classList.toggle("era-open", on);
  if (eraBtn) eraBtn.setAttribute("aria-expanded", String(on));
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { closeLightbox(); togglePanel(false); toggleEraList(false); }
});
document.addEventListener("click", (e) => { // 點選單以外的地方就收起來
  if (document.body.classList.contains("era-open") && !e.target.closest("#eraNav")) toggleEraList(false);
});

function setBarHeight() {
  document.documentElement.style.setProperty("--bar-h", $("eraNav").offsetHeight + "px");
}


/* ---------- 時間軸捲軸：拖曳左邊時間軸上的金色滑塊，整條時間軸跟著移動，並顯示目前的年份 ----------
   滑塊固定在畫面上、對齊時間軸線的位置，運作方式像捲軸：滑塊位置 = 目前捲動進度。
   只有抓住滑塊拖曳才會移動（軸線本身不會被觸發，避免誤觸）；拖曳時會在時間軸左邊顯示年份。
   平常快速滑動頁面時，年份也會短暫浮現。 */
const SC = { box: null, thumb: null, yEl: null, drag: false, pend: null, grab: 0, p: 0, lastY: 0, hideT: 0, raf: 0, m: null, dirty: true, py: null, year: "", y: 0, y0: 0, s0: 0, touch: false, to: null };
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// 量測：會觸發版面計算，所以只在版面改變時做一次（視窗大小、時間軸高度、篩選、展開收合）。
// 捲動與拖曳時只用這份快取來算位置，不再讀取版面（iPad 上拖曳進度條卡頓的主因）。
function scrubMeasure() {
  SC.dirty = false;
  const ul = document.querySelector("#timeline .events");
  if (!ul) { SC.m = null; return; }
  const sy = window.scrollY, r = ul.getBoundingClientRect();
  const axis = parseFloat(getComputedStyle(ul, "::before").left) || 0; // 軸線離時間軸左邊多遠
  const wasHidden = SC.box.hidden; SC.box.hidden = false; // 隱藏中的元素量不到尺寸，量的時候先顯示
  const br = SC.box.getBoundingClientRect(), th = SC.thumb.offsetHeight, bw = SC.box.offsetWidth;
  SC.box.hidden = wasHidden;
  const marks = [];
  for (const mk of ul.querySelectorAll(".year-mark")) {
    if (mk.closest(".era-group.collapsed")) continue;
    marks.push({ y: mk.dataset.year, t: mk.getBoundingClientRect().top + sy }); // 年份標記在整頁的位置
  }
  const startY = Math.max(0, r.top + sy - 8);
  // 用軸線自己的底部（固定為 100svh）計算，手機網址列收合、展開時滑塊才不會跳一格
  const endY = Math.max(0, document.documentElement.scrollHeight - (br.bottom || window.innerHeight));
  SC.m = { ulTop: r.top + sy, ulBottom: r.bottom + sy, startY, endY, ok: endY - startY >= 160 && br.height > 0, marks, boxTop: br.top, railH: br.height, th };
  SC.box.style.left = (r.left + axis - bw / 2) + "px";
}

function scrubUpdate() {
  SC.raf = 0;
  if (!SC.box) return;
  const body = document.body;
  if (body.classList.contains("intro-open")) { SC.box.hidden = true; return; }
  if (body.classList.contains("entering")) { SC.box.hidden = true; SC.dirty = true; setTimeout(scrubSchedule, 250); return; } // 進場動畫期間先不顯示
  if ((SC.dirty && !SC.drag) || !SC.m) scrubMeasure(); // 拖曳中不重新量，手指和滑塊的對應才不會中途改變
  const m = SC.m;
  if (!m) { SC.box.hidden = true; return; }
  SC.box.hidden = !m.ok;
  if (!m.ok) return;
  const span = m.endY - m.startY, th = m.th, track = Math.max(1, m.railH - th);
  let y;
  if (SC.drag) { // 拖曳：滑塊直接跟著手指走，再由滑塊位置換算要捲到哪裡
    y = SC.y;
    if (SC.py !== null) { // 每一幀只處理最新的手指位置（合併多餘的 pointermove）
      const lo = Math.min(SC.y0, 0), hi = Math.max(SC.y0, track);
      y = Math.min(hi, Math.max(lo, SC.py - SC.grab));
      SC.py = null;
      const top = SC.s0 > m.startY ? m.startY : 0;
      let to = SC.s0; // 以按下去的位置為基準，往上、往下各自換算，按下時頁面不會跳動
      if (y > SC.y0) to += (y - SC.y0) / Math.max(hi - SC.y0, track / 2) * (m.endY - SC.s0);
      else if (y < SC.y0) to -= (SC.y0 - y) / Math.max(SC.y0 - lo, track / 2) * (SC.s0 - top);
      // 觸控：拖曳中只平移內容，放開才真正捲到該位置（畫面看起來不變）
      if (SC.touch) { SC.to = to; scrubShift(SC.s0 - to); }
      else window.scrollTo(0, to);
    }
  }
  const sy = window.scrollY;
  if (!SC.drag) { // 平常：滑塊反映捲動進度，並限制在時間軸線的範圍內
    const p = span > 0 ? clamp01((sy - m.startY) / span) : 0;
    const minY = m.ulTop - sy - m.boxTop - 12, maxY = m.ulBottom - sy - m.boxTop - th + 12;
    y = Math.min(Math.max(p * track, minY), Math.max(minY, maxY));
  }
  SC.y = y;
  SC.thumb.style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
  if (SC.box.classList.contains("active")) { // 年份：滑塊中心對到的那一年
    const ref = (SC.to !== null ? SC.to : sy) + m.boxTop + y + th / 2;
    let yr = null;
    for (const mk of m.marks) { if (mk.t < ref) yr = mk.y; else break; }
    if (yr === null && m.marks.length) yr = m.marks[0].y;
    yr = yr || "";
    if (yr !== SC.year) { SC.year = yr; SC.yEl.textContent = yr; }
  }
}
function scrubSchedule() { if (!SC.raf) SC.raf = requestAnimationFrame(scrubUpdate); }
function scrubInvalidate() { SC.dirty = true; scrubSchedule(); }
function scrubNow() { SC.dirty = true; if (SC.raf) { cancelAnimationFrame(SC.raf); SC.raf = 0; } scrubUpdate(); } // 版面一變就同步更新（不等下一幀）
function scrubPoke() { // 顯示年份，停止移動 0.9 秒後淡出（拖曳中不淡出）
  SC.box.classList.add("active");
  clearTimeout(SC.hideT);
  if (!SC.drag) SC.hideT = setTimeout(() => SC.box.classList.remove("active"), 900);
  scrubSchedule();
}

function scrubMove(clientY) { SC.py = clientY; scrubSchedule(); }

// 觸控拖曳時：平移內容來取代捲動視窗。畫面會跟著動，但視窗沒捲動，iOS 回報的手指座標就不會亂跳
function scrubShift(dy) {
  for (const n of [document.querySelector("main"), document.querySelector("footer")]) n.style.transform = dy ? `translate3d(0,${dy}px,0)` : "";
}

function setupScrubber() {
  if (SC.box) return;
  const box = el("div", "scrub");
  box.hidden = true;
  box.setAttribute("aria-hidden", "true");
  const thumb = el("div", "scrub-thumb");
  const tip = el("div", "scrub-tip");
  SC.yEl = el("span", "scrub-year");
  tip.append(SC.yEl);
  thumb.append(el("span", "scrub-bar"), tip);
  box.append(thumb);
  document.body.append(box);
  SC.box = box; SC.thumb = thumb;

  const begin = () => {
    SC.drag = true;
    box.classList.add("drag");
    document.documentElement.classList.add("scrubbing"); // 拖曳時關掉平滑捲動，才會即時跟手
    document.body.classList.add("scrubbing");
    scrubPoke();
  };
  thumb.addEventListener("pointerdown", (e) => { // 只有按住滑塊才會開始拖曳
    if (e.button > 0 || SC.drag) return; // 拖曳中忽略第二根手指或手掌誤觸
    scrubMeasure(); // 按下去時重新量一次，確保快取是最新的
    const m0 = SC.m; if (!m0 || !m0.ok) return;
    scrubUpdate(); // 先把滑塊更新到目前位置
    // 記住按下去時手指、滑塊、頁面三者的位置
    SC.y0 = SC.y; SC.s0 = window.scrollY; SC.py = null;
    SC.touch = e.pointerType !== "mouse"; SC.to = null;
    SC.grab = e.clientY - SC.y;
    if (SC.touch) document.body.style.minHeight = document.documentElement.scrollHeight + "px"; // 固定頁面高度，平移時視窗才不會被往回推
    SC.pend = { id: e.pointerId };
    try { thumb.setPointerCapture(e.pointerId); } catch (err) {}
    begin();
    e.preventDefault();
  });
  thumb.addEventListener("pointermove", (e) => {
    if (!SC.drag || !SC.pend || e.pointerId !== SC.pend.id) return;
    scrubMove(e.clientY);
  });
  const end = (e) => {
    if (!SC.pend || (e && e.pointerId !== SC.pend.id)) return;
    SC.pend = null;
    if (SC.drag) {
      if (SC.py !== null) scrubUpdate(); // 放開前最後一次移動也要套用
      SC.drag = false;
      scrubShift(0);
      if (SC.to !== null) { window.scrollTo({ top: SC.to, behavior: "instant" }); SC.to = null; }
      document.body.style.minHeight = "";
      thumb.blur();
      box.classList.remove("drag");
      document.documentElement.classList.remove("scrubbing");
      document.body.classList.remove("scrubbing");
      scrubPoke();
      updateCurrent();
    }
  };
  thumb.addEventListener("pointerup", end);
  thumb.addEventListener("pointercancel", end);
  thumb.addEventListener("lostpointercapture", end);
  // 保險：手勢被系統打斷、切換 App 時也要結束拖曳，滑塊才不會卡在實心狀態
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  window.addEventListener("blur", () => end());
  document.addEventListener("visibilitychange", () => end());

  SC.lastY = window.scrollY;
  window.addEventListener("scroll", () => {
    const d = Math.abs(window.scrollY - SC.lastY); SC.lastY = window.scrollY;
    if (d > 40 && !box.hidden) scrubPoke(); // 快速滑動頁面時，也讓年份浮現
    scrubSchedule();
  }, { passive: true });
  window.addEventListener("resize", scrubInvalidate);
  window.addEventListener("load", scrubInvalidate);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(scrubInvalidate);
  if (window.ResizeObserver) { // 事件展開／收合、歷史上的今天展開、篩選後，版面高度會改變：同一幀內立刻重算滑塊位置，滑塊才不會停在舊位置
    const ro = new ResizeObserver(scrubNow);
    ro.observe($("timeline")); ro.observe(document.querySelector("main"));
  }
  scrubSchedule();
}

// 建立一組篩選按鈕（標籤）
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
  eraBtn = el("button", "eras-pick");
  eraBtn.type = "button";
  eraBtn.setAttribute("aria-haspopup", "true");
  eraBtn.setAttribute("aria-expanded", "false");
  eraLabel = el("span", "eras-pick-t", "選擇時期");
  eraBtnIcon = el("span", "eras-pick-i");
  eraBtn.append(eraBtnIcon, eraLabel, el("span", "car", "▾"));
  eraBtn.onclick = () => toggleEraList();
  nav.append(eraBtn);
  filterBtn = el("button", "eras-filter", "搜尋／篩選");
  filterBtn.type = "button";
  filterBtn.onclick = () => togglePanel();
  nav.append(filterBtn);
  const eraList = el("div", "era-list"); // 電腦版是側邊列表；手機版是點開才出現的下拉選單
  nav.append(eraList);
  for (const era of DATA.eras) {
    eraName[era.id] = era.name_zh || era.name;
    const a = el("a");
    const ic = iconEl(era.icon);
    if (ic && /blood|botdf/i.test(`${era.id} ${era.name} ${era.name_zh || ""}`)) ic.classList.add("ico-blood");
    if (ic) a.append(ic);
    const t = el("span", "era-t", era.name_zh || era.name);
    t.append(el("small", "", era.years));
    a.append(t);
    a.href = "#" + era.id;
    a.addEventListener("click", (e) => { e.preventDefault(); togglePanel(false); toggleEraList(false); jumpToEra(era.id); });
    eraList.append(a);
    navLinks[era.id] = a;
  }
  if (DATA.tags && Object.keys(DATA.tags).length) buildChips("tagChips", DATA.tags, activeTags);
  else $("tagGroup").hidden = true;

  $("search").addEventListener("input", (e) => { query = e.target.value.trim().toLowerCase(); render(); });
  $("clear").onclick = () => {
    activeTags.clear(); query = ""; $("search").value = "";
    allChips.forEach((b) => { b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); });
    render();
  };
  $("panelClose").onclick = () => togglePanel(false);
  setupGroups();
  setBarHeight();
  window.addEventListener("resize", setBarHeight);
}

/* ---------- 今日語錄 ----------
   語錄放在 timeline.json 的 "quotes" 陣列。每天自動挑一句，同一天所有人、重新整理都是同一句，隔天換下一句。
   做法：把「自 1970 年起的第幾天」當成順序，所有語錄輪完一圈才會重複；每一圈的順序用該圈的編號洗牌，所以不會永遠照陣列順序。
   沒有 quotes 或陣列是空的，整個區塊不顯示。 */
function seededShuffle(n, seed) { // mulberry32 亂數 + Fisher–Yates 洗牌（同一個 seed 永遠得到同一個順序）
  let s = (seed + 0x6D2B79F5) >>> 0;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; }
  return a;
}
// 名言只有一行時置中，超過一行維持原本排版（寬度或字型改變時重新判斷）
function centerShortQuote(box, txt) {
  const check = () => {
    box.classList.add("one-line"); // 先套用置中再量，確保置中後真的還是一行
    if (txt.offsetHeight > parseFloat(getComputedStyle(txt).lineHeight) * 1.5) box.classList.remove("one-line");
  };
  check();
  if (window.ResizeObserver) new ResizeObserver(check).observe(txt);
}
function buildQuote() {
  const box = $("quote");
  if (!box) return;
  const list = (DATA.quotes || []).filter((q) => q && (q.text_zh || q.text));
  box.replaceChildren();
  if (!list.length) { box.hidden = true; return; }
  const now = appNow();
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000); // 以使用者本地日期為準
  const cycle = Math.floor(day / list.length);
  const q = list[seededShuffle(list.length, cycle)[day % list.length]];
  // 中文與英文原文一律完整顯示，下面一排是出處。
  const zh = q.text_zh, en = q.text;
  const bq = el("blockquote");
  const txt = el("p", "q-text", zh ? `「${zh}」` : `“${en}”`);
  bq.append(txt);
  if (zh && en) bq.append(el("p", "q-en", `“${en}”`));
  const foot = el("div", "q-foot");
  const by = [q.by || "麥可傑克森", q.source].filter(Boolean).join("｜");
  const src = el("p", "q-by");
  if (q.source_url) { const a = el("a", "", by); a.href = q.source_url; a.target = "_blank"; a.rel = "noopener"; src.append("— ", a); }
  else src.textContent = "— " + by;
  foot.append(src);
  bq.append(foot);
  box.append(bq);
  box.hidden = false;
  centerShortQuote(box, txt);
}

// 網址參數預覽：?today=09-07 或 ?today=2027-09-07，沒帶或格式不對就用裝置的今天
function appNow() {
  const now = new Date();
  const m = /^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})$/.exec(new URLSearchParams(location.search).get("today") || "");
  if (!m) return now;
  const mm = +m[2], dd = +m[3];
  let y = m[1] ? +m[1] : now.getFullYear();
  if (!m[1] && mm === 2 && dd === 29) while (new Date(y, 1, 29).getDate() !== 29) y++; // 沒寫年份的 2/29 改用閏年
  const d = new Date(y, mm - 1, dd);
  return d.getMonth() === mm - 1 && d.getDate() === dd ? d : now; // 擋掉 13-01、02-30 這類日期
}

/* ---------- 歷史上的今天 ----------
   以使用者裝置的日期（月／日）比對所有「有完整月日」的事件，列出歷年同一天發生的事。
   今天沒有任何事件時，整個區塊不顯示。
   點事件會跳到時間軸上該事件並展開；事件被篩選掉就先清除篩選；所屬時期被收合就先展開。 */
function buildToday() {
  const box = $("today");
  if (!box) return;
  const now = appNow();
  const cy = now.getFullYear(), tm = now.getMonth() + 1, td = now.getDate();
  const list = (DATA.events || [])
    .filter((ev) => { const p = dateParts(ev.date); return p.m === tm && p.d === td; })
    .sort((a, b) => dateParts(a.date).y - dateParts(b.date).y);
  box.replaceChildren();
  if (!list.length) { box.hidden = true; return; }

  // 標題列：跟時間軸上的時期名稱同一種樣式（金色粗體、筆數、箭頭），點一下可收合／展開，並記住選擇
  let collapsed = false;
  try { collapsed = localStorage.getItem("mj-today-collapsed") === "1"; } catch (e) {}
  const head = el("button", "today-head");
  head.type = "button";
  head.append(el("span", "today-ttl", "歷史上的今天"), el("time", "today-date", `${tm}月${td}日`), el("span", "today-count", `${list.length} 筆`), el("span", "era-chev", "▾"));
  head.setAttribute("aria-expanded", String(!collapsed));
  box.classList.toggle("collapsed", collapsed);
  head.addEventListener("click", () => {
    const on = box.classList.toggle("collapsed");
    head.setAttribute("aria-expanded", String(!on));
    try { localStorage.setItem("mj-today-collapsed", on ? "1" : "0"); } catch (e) {}
    setTimeout(scrubInvalidate, 350);
  });

  const ul = el("ul", "today-list");
  const LIMIT = 5;
  list.forEach((ev, i) => {
    const li = el("li", i >= LIMIT ? "today-more-item" : "");
    const b = el("button", "today-item");
    b.type = "button";
    const y = dateParts(ev.date).y, ago = cy - y;
    const tt = el("span", "tt", ev.title_zh || ev.title);
    if ((ev.tags || []).length) { // 標籤接在名稱後面，放不下時整組一起換行
      const group = el("span", "tags");
      group.append(...ev.tags.flatMap((k) => [el("wbr"), pill(k, "pill")]));
      tt.append(el("wbr"), group);
    }
    b.append(el("span", "ty", String(y)), tt);
    b.addEventListener("click", () => {
      b.blur(); // 點完就取消焦點，區塊顏色立刻恢復（手機也不會卡在按下的顏色）
      jumpToEvent(ev._i);
    });
    li.append(el("span", "tn", ago > 0 ? `${ago} 年前` : "今年"), b); // 「N 年前」放在區塊外面的左邊
    ul.append(li);
  });
  const inner = el("div", "today-inner");
  inner.append(ul);
  if (list.length > LIMIT) {
    const more = el("button", "today-toggle", `顯示全部 ${list.length} 筆`);
    more.type = "button";
    more.setAttribute("aria-expanded", "false");
    more.addEventListener("click", () => {
      const on = box.classList.toggle("all");
      more.setAttribute("aria-expanded", String(on));
      more.textContent = on ? "收起" : `顯示全部 ${list.length} 筆`;
      scrubInvalidate();
    });
    inner.append(more);
  }
  const body = el("div", "today-body");
  body.append(inner);
  box.append(head, body);
  box.hidden = false;
}

/* ---------- 近期更新：右下角按鈕＋彈出視窗 ----------
   「事件更新」讀 timeline.json 的 "changelog"；「功能更新」讀 "feature_updates"。兩個都沒有資料時不顯示按鈕。 */
function buildRecent() {
  const btn = $("recentBtn"), dlg = $("recentDlg");
  if (!btn || !dlg) return;
  const valid = (v) => (Array.isArray(v) ? v : []).filter((x) => x && x.title);
  const time = (s) => Date.parse(s) || 0;
  const events = valid(DATA.changelog).sort((a, b) => time(b.added_at) - time(a.added_at));
  const features = valid(DATA.feature_updates).sort((a, b) => time(b.date) - time(a.date));
  if (!events.length && !features.length) return;

  const shut = () => { // 先播關閉動畫，播完才真的關掉視窗
    document.documentElement.classList.remove("dlg-open");
    if (!dlg.open || dlg.classList.contains("closing")) return;
    const done = () => { dlg.classList.remove("closing"); dlg.close(); };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
    dlg.classList.add("closing");
    setTimeout(done, 220); // 要和 CSS 的關閉動畫時間一致
  };
  const dotDate = (d) => { const p = dateParts(d || ""); return [p.y, p.m, p.d].filter(Boolean).join("."); };

  // 一個事件列：時間軸上找得到就能點過去
  const eventRow = (c, addedAt) => {
    const ev = (DATA.events || []).find((e) => c.id && e.id === c.id)
      || (DATA.events || []).find((e) => e.date === c.date && (e.title_zh || e.title) === c.title);
    const item = el(ev ? "button" : "div", "rc-item"); // 時間軸上找不到的項目只顯示、不能點
    const added = /^\d{4}-(\d{2})-(\d{2})/.exec(addedAt || "");
    const meta = [c.date ? dotDate(c.date) : "", added ? `${+added[1]}/${+added[2]} 新增` : ""].filter(Boolean).join("　｜　");
    item.append(el("span", "rc-meta", meta), el("span", "rc-title", c.title));
    if (ev) {
      item.type = "button";
      item.addEventListener("click", () => { shut(); jumpToEvent(ev._i); });
    }
    const li = el("li"); li.append(item);
    return li;
  };
  // 彙總列（有 "items" 明細）：點一下展開／收起這次更新了哪些
  const groupRow = (c) => {
    const list = el("ul", "rc-list rc-sub");
    list.append(...valid(c.items).map((x) => eventRow(x, "")));
    list.hidden = true;
    const head = el("button", "rc-item rc-group");
    head.type = "button";
    head.setAttribute("aria-expanded", "false");
    const added = /^\d{4}-(\d{2})-(\d{2})/.exec(c.added_at || "");
    const hint = el("span", "rc-more", "查看明細 ▾");
    head.append(el("span", "rc-meta", added ? `${+added[1]}/${+added[2]} 更新` : ""), el("span", "rc-title", c.title), hint);
    head.addEventListener("click", () => {
      list.hidden = !list.hidden;
      head.setAttribute("aria-expanded", String(!list.hidden));
      hint.textContent = list.hidden ? "查看明細 ▾" : "收起明細 ▴";
    });
    const li = el("li"); li.append(head, list);
    return li;
  };

  const eventList = el("ul", "rc-list");
  for (const c of events) eventList.append(valid(c.items).length ? groupRow(c) : eventRow(c, c.added_at));

  const featureList = el("ul", "rc-list");
  for (const f of features) {
    const item = el("div", "rc-item");
    item.append(el("span", "rc-meta", dotDate(f.date)), el("span", "rc-title", f.title));
    if (f.desc) item.append(el("span", "rc-desc", f.desc));
    const li = el("li"); li.append(item); featureList.append(li);
  }

  const top = el("div", "rc-head");
  const x = el("button", "rc-x", "×");
  x.type = "button"; x.setAttribute("aria-label", "關閉"); x.onclick = shut;
  top.append(el("h2", "", "近期更新"), x);

  const tabs = el("div", "rc-tabs");
  const body = el("div", "rc-body");
  const panes = [["事件更新", eventList, events.length], ["功能更新", featureList, features.length]].map(([name, list, n]) => {
    const tab = el("button", "rc-tab", name);
    tab.type = "button";
    const pane = el("div");
    pane.append(n ? list : el("p", "rc-empty", `目前沒有${name}`));
    tab.onclick = () => select(tab);
    tabs.append(tab); body.append(pane);
    return { tab, pane };
  });
  function select(tab) {
    for (const p of panes) {
      p.pane.hidden = p.tab !== tab;
      p.tab.setAttribute("aria-pressed", String(p.tab === tab));
    }
    body.scrollTop = 0;
  }
  select(panes[events.length ? 0 : 1].tab);

  dlg.replaceChildren(top, tabs, body);
  btn.onclick = () => { dlg.showModal(); document.documentElement.classList.add("dlg-open"); };
  dlg.addEventListener("click", (e) => { if (e.target === dlg) shut(); }); // 點視窗外的暗色區域關閉
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); shut(); }); // 按 Esc 也播關閉動畫
  dlg.addEventListener("close", () => document.documentElement.classList.remove("dlg-open"));
  btn.hidden = false;
}

// 畫面外的事件高度是預估值，捲到定點後再校正一次，跳轉才會準。使用者自己動了畫面就不校正
function settleScroll(node, block) {
  let prev = null, same = 0, tries = 0, fixes = 0, touched = false;
  const types = ["wheel", "touchstart", "pointerdown", "keydown"];
  const mark = () => { touched = true; };
  types.forEach((t) => window.addEventListener(t, mark, { passive: true, capture: true }));
  const timer = setInterval(() => {
    same = window.scrollY === prev ? same + 1 : 0;
    prev = window.scrollY;
    if (!touched && same < 2 && ++tries < 40) return; // 還在捲動中
    if (!touched) {
      node.scrollIntoView({ block, behavior: "instant" });
      if (++fixes < 6 && tries < 40) { same = 0; prev = null; return; } // 圖片陸續載入會把版面推開，多校正幾次
    }
    clearInterval(timer);
    types.forEach((t) => window.removeEventListener(t, mark, { capture: true }));
  }, 120);
}

// 左側時期：自己捲動（收合的先展開），到定點後再校正，位置才準
function jumpToEra(id) {
  const mark = document.getElementById(id);
  if (!mark) return; // 這個時期被篩選掉了
  const collapsed = collapsedEras.has(id);
  if (collapsed) setEraCollapsed(id, false);
  history.replaceState(null, "", "#" + id);
  const go = () => {
    mark.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    settleScroll(mark, "start");
    setTimeout(updateCurrent, 600);
  };
  collapsed ? setTimeout(go, 380) : go();
}

function jumpToEvent(i) {
  if (!$("timeline")) { location.href = "/timeline?ev=" + i; return; }
  let li = document.querySelector(`.ev[data-ev="${i}"]`);
  if (!li) { $("clear").click(); li = document.querySelector(`.ev[data-ev="${i}"]`); } // 被篩選掉了：清除篩選後再找
  if (!li) return;
  const g = li.closest(".era-group.collapsed");
  if (g) setEraCollapsed(g.dataset.era, false); // 所屬時期被收合：先展開
  const go = () => {
    li.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    settleScroll(li, "center");
    loadEventMedia(li);
    li.classList.add("open", "flash");
    const btn = li.querySelector(".title-btn");
    if (btn) btn.setAttribute("aria-expanded", "true");
    setTimeout(() => li.classList.remove("flash"), 2200);
    setTimeout(updateCurrent, 600);
  };
  g ? setTimeout(go, 380) : go();
}

/* ---------- 年度照片集：語錄下方橫向排列、可拖動，依年份排序，點一下跳到時間軸的那一年 ----------
   照片來自 timeline.json 的 "year_images"。自動播放；也能用橫軸、滾輪、拖動或手指瀏覽。 */
const STRIP_SPEED = 50; // 自動播放速度（每秒幾像素），想快一點就調大
function jumpToYear(y) {
  if (!$("timeline")) { location.href = "/timeline?year=" + y; return; }
  // 找這一年的年份標記；那一年沒有事件時，跳到下一個有事件的年份
  const find = () => {
    const marks = [...document.querySelectorAll(".year-mark")].sort((a, b) => a.dataset.year - b.dataset.year);
    return marks.find((m) => Number(m.dataset.year) >= y) || marks[marks.length - 1];
  };
  let mark = document.querySelector(`.year-mark[data-year="${y}"]`);
  if (!mark && !$("clear").hidden) $("clear").click(); // 被篩選掉了：清除篩選後再找
  mark = mark || find();
  if (!mark) return;
  const g = mark.closest(".era-group.collapsed");
  if (g) setEraCollapsed(g.dataset.era, false);
  const go = () => {
    mark.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    settleScroll(mark, "start");
    setTimeout(updateCurrent, 600);
  };
  g ? setTimeout(go, 380) : go();
}

function buildYearStrip() {
  const images = DATA.year_images || {};
  const years = Object.keys(images).filter((y) => images[y]).map(Number).sort((a, b) => a - b);
  if (!years.length) return;
  const box = el("section", "ystrip");
  box.setAttribute("aria-label", "年度照片集");
  const item = (y) => {
    const btn = el("button", "ys-item");
    btn.type = "button";
    btn.setAttribute("aria-label", `跳到 ${y} 年`);
    const img = el("img");
    img.alt = ""; img.decoding = "async"; img.draggable = false;
    img.dataset.src = images[y]; // 快輪到它出現時才載入
    btn.append(img, el("span", "ys-year", String(y)));
    btn.onclick = () => jumpToYear(y);
    return btn;
  };
  box.append(...years.map(item));
  const bar = el("input", "ys-bar");
  bar.type = "range"; bar.min = 0; bar.max = 999; bar.value = 0;
  bar.setAttribute("aria-label", "移動年度照片");
  const wrap = el("div", "ystrip-wrap");
  wrap.append(box, bar);
  $("yearSlot").append(wrap);
  runStrip(wrap, box, bar);
}

// 無限輪播：不使用瀏覽器捲動（iOS 上容易卡），改用 transform 移動每張照片；
// 最後一張後面直接接第一張。畫面外的照片會隱藏，手機負擔較小。
function runStrip(wrap, box, bar) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches; // 減少動態效果：不自動播放
  const items = [...box.children];
  let pos = 0, step = 0, width = 0, total = 0, loop = false;
  let v = 0, glide = 0, last = 0, hover = false, onScreen = true, holdUntil = 0;
  let drag = null, moved = false;
  const mod = (a, n) => ((a % n) + n) % n;
  const hold = () => { holdUntil = performance.now() + 2000; }; // 手動操作後 2 秒再繼續播放

  const render = () => {
    if (!step) return;
    pos = loop ? mod(pos, total) : Math.min(Math.max(pos, 0), Math.max(total - width, 0));
    items.forEach((it, i) => {
      // 左邊多留一格，照片才會整張滑出畫面後再繞到隊伍最後面
      const x = loop ? mod(i * step - pos + step, total) - step : i * step - pos;
      const show = x > -step && x < width;
      if (x > -step * 2 && x < width + step * 2) {
        const img = it.firstChild;
        if (img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; }
      }
      it.style.visibility = show ? "visible" : "hidden";
      if (show) it.style.transform = `translate3d(${x}px,0,0)`;
    });
    const span = loop ? total : Math.max(total - width, 1);
    bar.value = Math.min(999, Math.round((pos / span) * 1000));
  };
  const measure = () => {
    if (!items.length || !box.clientWidth) return;
    width = box.clientWidth;
    const w = items[0].offsetWidth, gap = window.innerWidth <= 639 ? 10 : 14;
    step = w + gap;
    total = step * items.length;
    loop = total >= width + step * 2;
    box.style.height = items[0].offsetHeight + 4 + "px";
    render();
  };
  items.forEach((it) => {
    it.firstChild.onerror = () => { items.splice(items.indexOf(it), 1); it.remove(); measure(); }; // 讀不到的照片整格拿掉
  });
  new ResizeObserver(measure).observe(box);
  let raf = 0; // 動畫迴圈：離開畫面就整個停掉，回到畫面再啟動
  if (window.IntersectionObserver) new IntersectionObserver((e) => {
    onScreen = e[e.length - 1].isIntersecting;
    if (onScreen && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    else if (!onScreen) { cancelAnimationFrame(raf); raf = 0; v = glide = 0; }
  }).observe(box);
  measure();

  wrap.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") hover = true; });
  wrap.addEventListener("pointerleave", () => { hover = false; });
  box.addEventListener("scroll", () => { box.scrollLeft = 0; }); // 鍵盤聚焦時瀏覽器不要自己捲

  // 橫軸
  bar.addEventListener("input", () => {
    v = glide = 0; hold();
    pos = (bar.value / 1000) * (loop ? total : Math.max(total - width, 0));
    render();
  });

  // 滑鼠滾輪
  box.addEventListener("wheel", (e) => {
    if (e.ctrlKey) return;
    let d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (e.deltaMode === 1) d *= 40;
    if (!loop && ((d < 0 && pos <= 0) || (d > 0 && pos >= total - width - 1))) return;
    e.preventDefault();
    v = 0; glide += d; hold();
  }, { passive: false });

  // 鍵盤左右鍵
  box.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    v = 0; glide += e.key === "ArrowLeft" ? -step : step; hold();
  });

  // 手指滑動與滑鼠拖動共用；放開後帶慣性滑行
  box.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    moved = Math.abs(v) > 100; // 滑行中點一下只是停住，不跳年份
    v = glide = 0;
    drag = { x: e.clientX, y: e.clientY, pos, lastX: e.clientX, t: e.timeStamp, on: false };
  });
  window.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.on) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - drag.y)) return;
      drag.on = true; moved = true; box.classList.add("dragging");
    }
    const dt = Math.max(e.timeStamp - drag.t, 8) / 1000;
    v = v * 0.3 + ((drag.lastX - e.clientX) / dt) * 0.7;
    drag.lastX = e.clientX; drag.t = e.timeStamp;
    pos = drag.pos - dx;
    render();
  });
  const up = (e) => {
    if (!drag) return;
    if (drag.on) hold();
    if (e.timeStamp - drag.t > 80 || e.type === "pointercancel") v = 0; // 停住才放手就不滑行
    v = Math.min(Math.max(v, -3000), 3000);
    drag = null;
    box.classList.remove("dragging");
  };
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
  box.addEventListener("click", (e) => {
    if (moved && e.detail) { e.preventDefault(); e.stopPropagation(); }
    moved = false;
  }, true);

  const frame = (now) => {
    const dt = last ? Math.min(now - last, 50) / 1000 : 0;
    last = now;
    const before = pos;
    if (drag) { /* 跟著手指 */ }
    else if (glide) {
      const m = Math.abs(glide) < 0.5 ? glide : glide * (1 - Math.exp(-dt * 12));
      pos += m; glide -= m;
    } else if (v) {
      pos += v * dt;
      v *= Math.exp(-dt * 3.5);
      if (Math.abs(v) < 20) v = 0;
      hold();
    } else if (!still && loop && tlReady && onScreen && !hover && now >= holdUntil && !box.querySelector(":focus-visible")) {
      pos += STRIP_SPEED * dt;
    }
    if (pos !== before) render();
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}

/* ---------- 整頁的滑鼠滾輪緩衝捲動 ----------
   滾一格不再一次跳一段，而是平順地滑過去。手機觸控、觸控板的細微滑動、鍵盤維持瀏覽器原本的行為。 */
const WHEEL_EASE = 9; // 越小滑得越久（越「絲滑」），越大越跟手
function setupSmoothWheel() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let cur = 0, to = 0, raf = 0, last = 0, set = 0, height = 0;
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  const maxY = () => document.documentElement.scrollHeight - window.innerHeight;
  // 滑鼠底下有自己能捲動的區塊（側邊欄、選單）時，交給瀏覽器處理
  const innerScroll = (node, d) => {
    for (; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(node).overflowY) &&
          (d < 0 ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight - 1)) return true;
    }
    return false;
  };
  const step = (now) => {
    // 中途被別的方式移動（拖捲軸、點照片跳年份、按返回頂部）就停手
    // 例外：頁面高度剛好改變（畫面外事件開始繪製）造成的位移，跟著平移後繼續滑
    const h = document.documentElement.scrollHeight, shift = window.scrollY - set;
    if (Math.abs(shift) > 2) {
      if (h === height) { raf = 0; return; }
      cur += shift; to += shift;
    }
    height = h;
    const dt = Math.min(Math.max(now - last, 0), 50) / 1000;
    last = now;
    to = Math.min(to, maxY());
    cur += (to - cur) * (1 - Math.exp(-dt * WHEEL_EASE));
    const done = Math.abs(to - cur) < 0.5;
    window.scrollTo({ top: done ? to : cur, behavior: "instant" });
    set = window.scrollY;
    raf = done ? 0 : requestAnimationFrame(step);
  };
  window.addEventListener("wheel", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.shiftKey || introOpen || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (!$("lightbox").hidden || $("recentDlg").open) return; // 開著視窗時不要捲動後面的網頁
    let d = e.deltaY;
    if (e.deltaMode === 1) d *= 40;
    else if (e.deltaMode === 2) d *= window.innerHeight;
    if (!raf && Math.abs(d) < 40) return; // 觸控板本來就很順
    if (innerScroll(e.target, d)) return;
    e.preventDefault();
    if (!raf || Math.abs(window.scrollY - set) > 2) {
      stop();
      cur = to = set = window.scrollY;
      last = performance.now();
      height = document.documentElement.scrollHeight;
      raf = requestAnimationFrame(step);
    }
    to = Math.min(Math.max(to + d, 0), maxY());
  }, { passive: false });
  // 點擊或按鍵時立刻停止滑行，避免和其他捲動打架
  window.addEventListener("pointerdown", stop, true);
  window.addEventListener("keydown", stop, true);
}

// 頁尾「問題回報／意見回饋」按鈕：把 Google 表單網址貼在引號裡，按鈕就會出現
const FEEDBACK_URL = "https://forms.gle/uzy5s2x2BaQbdCPz8";
function setupFeedback() {
  if (!FEEDBACK_URL) return;
  const a = el("a", "feedback-btn", "✎ 問題回報／意見回饋");
  a.href = FEEDBACK_URL; a.target = "_blank"; a.rel = "noopener";
  const note = document.querySelector(".foot-note");
  note.parentNode.insertBefore(a, note);
}

// 右下角「返回頂部」：往下捲一段距離後才出現
function setupToTop() {
  const btn = el("button", "to-top", "↑ 返回頂部");
  btn.type = "button";
  btn.onclick = () => window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  $("fab").prepend(btn); // 放在按鈕組最上面
  const update = () => btn.classList.toggle("show", window.scrollY > 400);
  window.addEventListener("scroll", update, { passive: true });
  update();
}

/* ---------- 進站畫面背景：在虛無中向前飛行 ----------
   Canvas 2D 簡易 3D：星點與照片都有 z 深度，每一幀往鏡頭靠近，飛過鏡頭後（z 太小）就回到遠方重新出現。
   照片從 timeline.json 收集（頁首照、年度照、事件照），用縮圖輪流使用，所以會一直循環。
   進入時 mult（速度倍率）快速拉高，星點變成長長的光線，就是「加速前進」。 */
const WZ = 2600, WZ_NEAR = 90, WBASE = 480;
const WP = { c: null, ctx: null, W: 0, H: 0, dpr: 1, f: 700, stars: [], cards: [], seg: [], cnt: new Int32Array(8),
             pool: [], pi: 0, ang: 0, thumbs: new Map(), loading: new Set(), mult: 1, raf: 0, last: 0,
             camX: 0, camY: 0, tx: 0, ty: 0, enterAt: 0, t0: 0, mobile: false, xcards: [] };
// 手機陀螺儀：nx／ny 是傾斜量（-1～1），sx／sy 是平滑後的值；ref 是「剛拿起手機時的角度」，以它當作正中央
const GY = { on: false, got: false, ref: null, ang: -1, nx: 0, ny: 0, sx: 0, sy: 0 };
const GY_SIGN_X = 1, GY_SIGN_Y = 1; // 如果覺得左右或上下方向相反，把對應的 1 改成 -1 就好
const GY_RANGE = 20;                // 傾斜幾度算「推到底」

// 首頁飛過的照片只讀 images/intro/：照片直接放進去就好，檔名不限
// 清單 list.json 由 build-list.js 在部署時自動產生
async function collectPhotos() {
  let files = [];
  try {
    const r = await fetch("images/intro/list.json", { cache: "no-cache" });
    if (r.ok) files = await r.json();
  } catch (e) {} // 讀不到清單時只顯示星空
  const a = files.map((f) => "images/intro/" + encodeURIComponent(f)); // 中文、空格、# 等檔名也能讀
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function warpLoad(url) {
  if (WP.thumbs.has(url) || WP.loading.has(url)) return;
  WP.loading.add(url);
  const img = new Image();
  img.decoding = "async";
  const fail = () => { WP.loading.delete(url); WP.thumbs.set(url, null); };
  const makeThumb = () => {
    WP.loading.delete(url);
    try {
      const sc = Math.min(1, 380 / Math.max(img.naturalWidth, img.naturalHeight, 1));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * sc)); c.height = Math.max(1, Math.round(img.naturalHeight * sc));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.ratio = c.width / c.height;
      c.born = performance.now(); // 用來讓剛載好的照片淡入
      WP.thumbs.set(url, c);
    } catch (e) { WP.thumbs.set(url, null); }
  };
  img.src = url;
  // 先在背景把圖解碼完再縮圖，避免動畫播放中突然頓一下
  if (img.decode) img.decode().then(makeThumb, fail);
  else { img.onload = makeThumb; img.onerror = fail; }
}

function warpNextPhoto() {
  const n = WP.pool.length;
  if (!n) return null;
  if (WP.ready) { // 開始播放後只輪流用已經備妥的照片，不再邊飛邊下載、解碼（手機卡頓的主因）
    const ok = [...WP.thumbs.keys()].filter((u) => WP.thumbs.get(u));
    if (ok.length >= 8) return ok[WP.pi++ % ok.length];
  }
  if (WP.thumbs.size > 40) { // 縮圖太多就丟掉最舊且沒在使用的，控制記憶體
    const used = new Set(WP.cards.concat(WP.xcards).map((c) => c.url));
    for (const k of WP.thumbs.keys()) { if (!used.has(k)) { WP.thumbs.delete(k); if (WP.thumbs.size <= 32) break; } }
  }
  for (let t = 0; t < n; t++) {
    const u = WP.pool[WP.pi++ % n];
    if (WP.thumbs.get(u) !== null) { warpLoad(u); return u; }
  }
  return null;
}

function warpNextLoaded() { // 優先挑已經載入好的照片，沒有的話才挑新的
  const n = WP.pool.length;
  for (let t = 0; t < n; t++) { const u = WP.pool[WP.pi++ % n]; if (WP.thumbs.get(u)) return u; }
  return warpNextPhoto();
}
function warpPlace(c, z, wide, keep) {
  c.z = z;
  c.ph = 0.6 + Math.random() * 0.9; // 照片還沒載入時，用這個長寬比畫「相框」代替
  WP.ang += 2.399963; // 黃金角：讓照片平均散開，不會擠在同一邊
  const r = wide ? 430 + Math.random() * 950 : 330 + Math.random() * 620; // wide：進入時額外的照片，從畫面兩側經過
  const xs = Math.min(1.5, Math.max(0.55, WP.W / WP.H * 1.1)), ys = Math.min(1.3, Math.max(0.8, WP.H / WP.W * 0.6));
  c.x = Math.cos(WP.ang) * r * xs; c.y = Math.sin(WP.ang) * r * ys;
  if (!keep) c.url = wide ? warpNextLoaded() : warpNextPhoto();
}

function warpSetPhotos(list) {
  WP.pool = list || [];
  WP.listed = true;
  if (!WP.c) return;
  for (const c of WP.cards) if (!c.url) c.url = warpNextPhoto();
  for (const c of WP.xcards) if (!c.url) c.url = warpNextPhoto(); // 額外照片也先載入，進入時才不會是空白
}

function warpResize() {
  const c = WP.c; if (!c) return;
  const r = c.getBoundingClientRect();
  WP.W = r.width; WP.H = r.height;
  WP.dpr = Math.min(window.devicePixelRatio || 1, WP.lowQ || WP.W < 640 ? 1 : 1.5); // 手機用 1 倍解析度
  c.width = Math.round(WP.W * WP.dpr); c.height = Math.round(WP.H * WP.dpr);
  WP.ctx.setTransform(WP.dpr, 0, 0, WP.dpr, 0, 0);
  WP.f = Math.max(WP.W, WP.H) * 0.62;
}

function warpFrame(now) {
  WP.raf = requestAnimationFrame(warpFrame);
  const dt = Math.min(0.05, (now - WP.last) / 1000 || 0.016);
  WP.last = now;
  WP.frames = (WP.frames || 0) + 1; // 進入時用來確認動畫真的有畫出來
  if (!WP.ready && !WP.enterAt) return; // 載入中：畫布不畫任何東西
  if (!WP.lowQ && !WP.enterAt && now - WP.t0 > 600 && now - WP.t0 < 6000) { // 效能偵測：連續太多幀太慢，就自動降低畫質（解析度降為 1x、星點與照片減半）
    WP.slow = (WP.slow || 0) + (dt > 0.034 ? 1 : 0);
    if (WP.slow > 25) {
      WP.lowQ = true; warpResize();
      WP.stars = WP.stars.filter((_, i) => i % 2 === 0);
      WP.cards.length = Math.max(4, Math.ceil(WP.cards.length / 2));
      WP.xcards.length = Math.ceil(WP.xcards.length / 2);
    }
  }
  if (!WP.W || !WP.H) warpResize(); // 手機第一次載入時版面偶爾還沒量到尺寸
  const entering = !!WP.enterAt;
  if (entering) { const e = Math.min(1, (now - WP.enterAt) / 1900); WP.mult = 4 + 54 * Math.pow(e, 1.8); } // 加速
  else if (WP.mult > 1.02) WP.mult = 1 + (WP.mult - 1) * Math.exp(-dt * 2.4); // 返回首頁：從高速慢慢減速回到巡航速度
  const ctx = WP.ctx, W = WP.W, H = WP.H, f = WP.f, cx = W / 2, cy = H / 2;
  const sp = WBASE * WP.mult, dz = sp * dt, L = Math.min(900, sp * 0.03 + 10);
  // 鏡頭輕微飄移：游標／手指位置 + 緩慢擺動
  const t = (now - WP.t0) / 1000;
  const gx = WP.tx + Math.sin(t * 0.31) * 110, gy = WP.ty + Math.cos(t * 0.23) * 70;
  if (GY.got) { // 手機：用傾斜取代游標，鏡頭方向與標題粒子的「推開」都跟著手機傾斜走
    const s2 = 1 - Math.exp(-dt * 7);
    GY.sx += (GY.nx - GY.sx) * s2; GY.sy += (GY.ny - GY.sy) * s2;
    WP.tx = GY.sx * 260; WP.ty = GY.sy * 170;
    if (PT.parts.length) {
      const g = Math.min(1, Math.max(0, (Math.hypot(GY.sx, GY.sy) - 0.15) / 0.35)); // 手機放平穩時不推；傾斜越多推得越用力
      if (g > 0 || PT.rk > 0) { PT.px = PT.W * (0.5 + GY.sx * 0.5); PT.py = PT.H * (0.5 + GY.sy * 0.5); PT.moved = now; PT.settled = false; }
      PT.rk = g;
    }
  }
  const sm = 1 - Math.exp(-dt * 2.5);
  WP.camX += (gx - WP.camX) * sm; WP.camY += (gy - WP.camY) * sm;
  const camX = WP.camX, camY = WP.camY;
  if (WP.intro && (Math.abs(camX - WP.vx) > 0.5 || Math.abs(camY - WP.vy) > 0.5)) { // 把鏡頭位置交給 CSS，文字與按鈕依各自的景深位移
    WP.vx = camX; WP.vy = camY;
    WP.intro.style.setProperty("--cx", camX.toFixed(1)); WP.intro.style.setProperty("--cy", camY.toFixed(1));
  }

  ctx.clearRect(0, 0, W, H);

  // 剛載入完成：整個星空從遠方慢慢靠近（far 由大變 0），同時淡入
  const born = entering ? 1 : Math.min(1, (now - WP.readyAt) / 2800);
  const appear = 1 - Math.pow(1 - born, 3), far = (1 - appear) * WZ * 1.3;
  ctx.globalAlpha = appear;

  // ---- 星點：分 8 組（4 種遠近 × 白／金），每組一次畫完，比逐顆畫快 ----
  WP.cnt.fill(0);
  const seg = WP.seg;
  for (const s of WP.stars) {
    if (s.ex && !entering) continue; // 額外的星點只在進入時出現
    s.z -= dz;
    if (s.z <= 40) { const a = Math.random() * 6.2832, r = s.ex ? 110 + Math.sqrt(Math.random()) * 900 : 40 + Math.sqrt(Math.random()) * 1500; s.x = Math.cos(a) * r; s.y = Math.sin(a) * r; s.z += WZ; }
    const k1 = f / (s.z + far), k2 = f / (s.z + far + L);
    const x1 = cx + (s.x - camX) * k1, y1 = cy + (s.y - camY) * k1;
    if (x1 < -50 || x1 > W + 50 || y1 < -50 || y1 > H + 50) continue;
    const d = s.z / WZ, b = (d < 0.25 ? 3 : d < 0.5 ? 2 : d < 0.75 ? 1 : 0) + (s.g ? 4 : 0);
    const arr = seg[b], i = WP.cnt[b]; WP.cnt[b] = i + 4;
    arr[i] = x1; arr[i + 1] = y1; arr[i + 2] = cx + (s.x - camX) * k2; arr[i + 3] = cy + (s.y - camY) * k2;
  }
  ctx.lineCap = "round";
  const widths = [0.7, 1, 1.4, 1.9], alphas = [0.28, 0.5, 0.75, 0.95];
  for (let b = 0; b < 8; b++) {
    const n = WP.cnt[b]; if (!n) continue;
    ctx.strokeStyle = b < 4 ? `rgba(243,239,230,${alphas[b]})` : `rgba(232,196,72,${alphas[b - 4]})`;
    ctx.lineWidth = widths[b & 3];
    ctx.beginPath();
    const arr = seg[b];
    for (let i = 0; i < n; i += 4) { ctx.moveTo(arr[i], arr[i + 1]); ctx.lineTo(arr[i + 2], arr[i + 3]); }
    ctx.stroke();
  }

  // ---- 照片：遠的先畫；飛過鏡頭後回到遠方，換下一張（照片循環） ----
  const cl = entering ? WP.cards.concat(WP.xcards) : WP.cards; // 進入時多加一批照片，從身旁飛過
  for (const c of cl) { c.z -= dz; if (c.z < WZ_NEAR) warpPlace(c, WZ + Math.random() * 300, c.ex); }
  cl.sort((a, b) => b.z - a.z);
  const pa = entering ? 0.62 + 0.3 * Math.min(1, (now - WP.enterAt) / 600) : 0.62;
  for (const c of cl) {
    if (!WP.ready && !entering) break; // 首頁還在載入：只畫星點，不畫照片
    const th = c.url ? WP.thumbs.get(c.url) : null;
    if (!th && !(entering && c.ex)) continue; // 沒有縮圖：只有進入動畫的額外物件會畫成相框
    const fade = Math.min(1, (WZ - c.z) / 650) * Math.min(1, (c.z - 150) / 320);
    if (fade <= 0) continue;
    const k = f / (c.z + far), sx = cx + (c.x - camX) * k, sy = cy + (c.y - camY) * k;
    const ratio = th ? th.ratio : c.ph;
    const long = 360 * k, w = ratio >= 1 ? long : long * ratio, h = ratio >= 1 ? long / ratio : long;
    if (sx + w / 2 < 0 || sx - w / 2 > W || sy + h / 2 < 0 || sy - h / 2 > H) continue;
    const soft = appear * (th && !entering ? Math.min(1, (now - th.born) / 900) : 1);
    ctx.globalAlpha = fade * pa * soft;
    if (th) ctx.drawImage(th, sx - w / 2, sy - h / 2, w, h);
    else { ctx.fillStyle = "rgba(243,239,230,.08)"; ctx.fillRect(sx - w / 2, sy - h / 2, w, h); ctx.strokeStyle = "rgba(232,196,72,.9)"; ctx.lineWidth = 1.5; ctx.strokeRect(sx - w / 2, sy - h / 2, w, h); }
    ctx.globalAlpha = fade * 0.4 * soft;
    ctx.strokeStyle = "#f3efe6"; ctx.lineWidth = 1;
    ctx.strokeRect(sx - w / 2, sy - h / 2, w, h);
  }
  ctx.globalAlpha = 1;
}

function warpStart() {
  const c = $("warpCanvas");
  if (!c || !c.getContext) return;
  WP.c = c; WP.ctx = c.getContext("2d");
  WP.intro = $("intro"); WP.vx = WP.vy = 1e9;
  WP.enterAt = 0; WP.mult = 1; WP.slow = 0; // 返回首頁時會重新啟動，要把進入時的狀態清掉
  warpResize();
  WP.mobile = WP.W < 640;
  const nStars = WP.mobile ? 260 : 520, nCards = WP.mobile ? 11 : 16; // 首頁同時飛過的照片張數
  const nExS = WP.mobile ? 220 : 460, nExC = WP.mobile ? 8 : 14; // 進入時額外加入的星點與照片
  WP.seg = Array.from({ length: 8 }, () => new Float32Array((nStars + nExS) * 4));
  WP.stars = Array.from({ length: nStars }, (_, i) => {
    const a = Math.random() * 6.2832, r = 40 + Math.sqrt(Math.random()) * 1500;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, z: 60 + Math.random() * WZ, g: i % 6 === 0 };
  });
  for (let i = 0; i < nExS; i++) {
    const a = Math.random() * 6.2832, r = 110 + Math.sqrt(Math.random()) * 900;
    WP.stars.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, z: 100 + Math.random() * WZ, g: i % 5 === 0, ex: true });
  }
  WP.cards = Array.from({ length: nCards }, (_, i) => { const o = {}; warpPlace(o, WZ * (i + 0.5) / nCards); return o; });
  WP.xcards = Array.from({ length: nExC }, (_, i) => { const o = { ex: true }; warpPlace(o, 500 + WZ * (i + 0.5) / nExC * 0.9, true); return o; });
  WP.t0 = WP.last = performance.now();
  WP.raf = requestAnimationFrame(warpFrame);
  window.addEventListener("resize", warpResize);
  if (WP.bound) return;
  WP.bound = true;
  $("intro").addEventListener("pointermove", (e) => {
    if (GY.got) return; // 已經在用陀螺儀就不吃觸控位置
    WP.tx = (e.clientX / (WP.W || 1) - 0.5) * 520; WP.ty = (e.clientY / (WP.H || 1) - 0.5) * 340;
  });
}
function warpBoost() {
  WP.enterAt = performance.now();
  window.removeEventListener("resize", warpResize); // 進入時網址列縮放會觸發 resize，重設畫布會讓畫面閃一下，所以不再處理
  // 額外的星點與照片分散在整段距離上，一開始加速就已經有很多東西從兩側擦過
  for (const s of WP.stars) if (s.ex) s.z = 100 + Math.random() * WZ;
  WP.xcards.forEach((c, i) => { if (!(c.url && WP.thumbs.get(c.url))) c.url = warpNextLoaded() || c.url; warpPlace(c, 450 + (WZ - 450) * (i + Math.random()) / WP.xcards.length, true, true); });
}
function warpStop() {  cancelAnimationFrame(WP.raf); WP.raf = 0; window.removeEventListener("resize", warpResize); window.removeEventListener("deviceorientation", gyroHandler); GY.on = GY.got = false; WP.cards = []; WP.xcards = []; WP.stars = []; WP.thumbs.clear(); }


/* ---------- 手機陀螺儀：用傾斜手機取代電腦版的游標 ----------
   電腦版：游標移動 → 鏡頭方向改變、標題粒子被推開。手機版：傾斜手機 → 同樣的效果。
   做法：拿第一筆角度當「正中央」，之後的傾斜量（除以 GY_RANGE 度）就是游標位置；正中央會慢慢跟著手握的角度走，不需要校正。
   iOS 13 以上要使用者按一下才能授權，所以會多一顆「開啟傾斜控制」的小按鈕；Android 不需要。 */
function gyroHandler(e) {
  if (e.beta == null || e.gamma == null) return; // 電腦瀏覽器偶爾會送一筆空值
  let a = (screen.orientation && screen.orientation.angle != null) ? screen.orientation.angle : (window.orientation || 0);
  a = ((a % 360) + 360) % 360;
  let h, v; // h：往螢幕右邊傾為正；v：螢幕上緣往上抬為正
  if (a === 90) { h = e.beta; v = -e.gamma; }
  else if (a === 270) { h = -e.beta; v = e.gamma; }
  else if (a === 180) { h = -e.gamma; v = -e.beta; }
  else { h = e.gamma; v = e.beta; }
  if (!GY.ref || GY.ang !== a) { GY.ref = { h, v }; GY.ang = a; }
  GY.ref.h += (h - GY.ref.h) * 0.003; GY.ref.v += (v - GY.ref.v) * 0.003; // 正中央慢慢跟著手勢走
  const cl = (x) => Math.max(-1, Math.min(1, x));
  GY.nx = cl((h - GY.ref.h) / GY_RANGE) * GY_SIGN_X;
  GY.ny = cl(-(v - GY.ref.v) / GY_RANGE) * GY_SIGN_Y; // 上緣往後仰 → 往上看
  GY.got = true;
}
function gyroSetup() {
  if (!window.DeviceOrientationEvent || !window.matchMedia("(pointer: coarse)").matches) return; // 只在觸控裝置啟用
  const btn = $("gyroBtn");
  const needAsk = typeof DeviceOrientationEvent.requestPermission === "function"; // iOS
  window.addEventListener("deviceorientation", gyroHandler);
  GY.on = true;
  if (needAsk && btn && !GY.btnBound) {
    GY.btnBound = true;
    setTimeout(() => { if (!GY.got && introOpen) btn.hidden = false; }, 700); // 700ms 內沒資料 = 還沒授權，才顯示按鈕
    btn.addEventListener("click", (e) => {
      e.stopPropagation(); // 按按鈕不要當成「進入網站」
      DeviceOrientationEvent.requestPermission().then((r) => { if (r === "granted") GY.ref = null; btn.hidden = true; }).catch(() => { btn.hidden = true; });
    });
  }
}

/* ---------- 進站畫面標題：粒子文字（Canvas 2D） ----------
   做法：把標題／副標題畫在看不見的畫布上，每隔幾個像素取樣有顏色的點，當作每個小方點的「目標位置」。
   每個粒子受三種力：彈簧力（拉回目標）、游標排斥力（靠近就被推開）、阻尼（慢慢停下）。
   被推離原位的粒子會暫時改用強調色（金色）。
   取樣用 2～3 倍解析度（PT.S），小字（手機的副標題）的細筆畫才不會被漏掉。 */
const PT = { canvas: null, ctx: null, parts: [], W: 0, H: 0, dpr: 1, S: 2, px: -9999, py: -9999, raf: 0, last: 0, t0: 0, moved: 0,
             settled: false, burst: false, rk: 1, base: "#f3efe6", accent: "#d4af37" };

const PT_MOBILE = window.matchMedia("(max-width: 639px)"); // 與 CSS 的手機版斷點一致
function ptSampleEl(o, off, cr, el, boost, out) {
  // 1) 用 Range 逐字量出「瀏覽器實際排版」的位置。不再自己算字寬，所以字距、斷行、標點壓縮都不會跑掉
  const chars = [], rg = document.createRange(), tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (tw.nextNode()) {
    const n = tw.currentNode; let i = 0;
    for (const ch of n.nodeValue) {
      const len = ch.length;
      if (ch.trim()) {
        rg.setStart(n, i); rg.setEnd(n, i + len);
        const b = rg.getBoundingClientRect();
        if (b.width) chars.push({ ch, left: b.left - cr.left, top: b.top - cr.top, w: b.width, h: b.height });
      }
      i += len;
    }
  }
  if (!chars.length) return;
  const S = PT.S;
  const cs = getComputedStyle(el);
  const fs = parseFloat(cs.fontSize);
  const stepC = Math.min(3, Math.max(1.4, fs / 14)) + boost * 0.5; // 取樣間距（CSS px）：字越小越密
  const stepD = Math.max(2, Math.round(stepC * S));                // 換算成高解析度畫布的像素
  const size = Math.max(1.3, stepD / S * 0.95);
  o.clearRect(0, 0, PT.W, PT.H);
  o.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  o.fillStyle = "#000";
  o.textBaseline = "alphabetic";
  const m = o.measureText("M");
  const asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
  let minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
  for (const c of chars) {
    const baseline = asc != null ? c.top + (c.h - (asc + desc)) / 2 + asc : c.top + c.h * 0.8;
    o.fillText(c.ch, c.left, baseline);
    minL = Math.min(minL, c.left); minT = Math.min(minT, c.top); maxR = Math.max(maxR, c.left + c.w); maxB = Math.max(maxB, c.top + c.h);
  }
  const x0 = Math.max(0, Math.floor(minL) - 8), y0 = Math.max(0, Math.floor(minT) - 8);
  const w = Math.min(Math.round(PT.W) - x0, Math.ceil(maxR - minL) + 20), h = Math.min(Math.round(PT.H) - y0, Math.ceil(maxB - minT) + 20);
  if (w <= 0 || h <= 0) return;
  const wd = Math.round(w * S), hd = Math.round(h * S);
  const d = o.getImageData(Math.round(x0 * S), Math.round(y0 * S), wd, hd).data;
  // 2) 每個格子看「覆蓋了多少」而不是只看中心那一個像素，細筆畫（橫、撇、點）才不會被漏掉；
  //    粒子放在格子內有字的像素的重心，輪廓會比固定網格更貼近字形
  const need = Math.max(2, Math.floor(stepD * stepD * 0.22));
  for (let yy = 0; yy < hd; yy += stepD) {
    const ye = Math.min(hd, yy + stepD);
    for (let xx = 0; xx < wd; xx += stepD) {
      const xe = Math.min(wd, xx + stepD);
      let cnt = 0, sx = 0, sy = 0;
      for (let y = yy; y < ye; y++) {
        for (let x = xx, idx = (y * wd + xx) * 4 + 3; x < xe; x++, idx += 4) if (d[idx] > 110) { cnt++; sx += x; sy += y; }
      }
      if (cnt >= need) out.push({ x: x0 + ((sx / cnt + 0.5) + (xx + (xe - xx) / 2)) / 2 / S, y: y0 + ((sy / cnt + 0.5) + (yy + (ye - yy) / 2)) / 2 / S, s: size });
    }
  }
}

const PT_DEPTH = { ".ln-zh>span": 0.03, ".ln-en>span": 0.03, ".sub-t": 0.05, ".mast-en": 0.025 };
function ptBuild() {
  const c = PT.canvas, cr = c.getBoundingClientRect();
  PT.W = cr.width; PT.H = cr.height;
  PT.dpr = Math.min(window.devicePixelRatio || 1, PT_MOBILE.matches ? 1.5 : 2);
  PT.S = Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 1)));
  c.width = Math.round(PT.W * PT.dpr); c.height = Math.round(PT.H * PT.dpr);
  PT.ctx.setTransform(PT.dpr, 0, 0, PT.dpr, 0, 0);
  const off = document.createElement("canvas");
  off.width = Math.round(PT.W * PT.S); off.height = Math.round(PT.H * PT.S);
  const o = off.getContext("2d", { willReadFrequently: true });
  o.setTransform(PT.S, 0, 0, PT.S, 0, 0);
  let targets, boost = 0;
  do { // 粒子太多（約 9000 以上）就把取樣間距加大，避免手機卡頓
    targets = [];
    const sels = [".ln-zh>span", ".ln-en>span"];
    if (!PT_MOBILE.matches) sels.push(".sub-t", ".mast-en"); // 手機只做主標題粒子，副標題維持一般文字
    for (const sel of sels) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const n0 = targets.length;
      ptSampleEl(o, off, cr, el, boost, targets);
      for (let i = n0; i < targets.length; i++) targets[i].f = PT_DEPTH[sel]; // 這組粒子的景深（越大越近、越跟著鏡頭動）
    }
    boost++;
  } while (targets.length > (PT_MOBILE.matches ? 3500 : 9000) && boost < 5); // 手機粒子少一點
  const parts = PT.parts;
  targets.forEach((t, i) => {
    let p = parts[i];
    if (!p) { // 新粒子：從畫面各處的隨機位置出發，每顆延遲一點點，才會陸續飛來
      p = { x: Math.random() * PT.W, y: Math.random() * PT.H, vx: 0, vy: 0, heat: 0, sc: 0, delay: Math.random() * 0.9 };
      parts.push(p);
    }
    p.tx = t.x; p.ty = t.y; p.s = t.s; p.f = t.f || 0;
  });
  parts.length = targets.length;
  PT.settled = false;
}

function ptDraw() {
  const ctx = PT.ctx, parts = PT.parts, cx = WP.camX, cy = WP.camY;
  ctx.clearRect(0, 0, PT.W, PT.H);
  ctx.fillStyle = PT.base;
  for (const p of parts) if (p.sc > 0 && p.heat <= 0.4) { const s = p.s * p.sc; ctx.fillRect(p.x - cx * p.f - s / 2, p.y - cy * p.f - s / 2, s, s); }
  ctx.fillStyle = PT.accent;
  for (const p of parts) if (p.sc > 0 && p.heat > 0.4) { const s = p.s * p.sc; ctx.fillRect(p.x - cx * p.f - s / 2, p.y - cy * p.f - s / 2, s, s); }
  PT.lcx = cx; PT.lcy = cy;
}
function ptFrame(now) {
  PT.raf = requestAnimationFrame(ptFrame);
  const dt = Math.min(0.05, (now - PT.last) / 1000 || 0.016);
  PT.last = now;
  if (PT.settled) { // 全部回到定位、游標也沒動：不用再運算（省電）；只有鏡頭位置明顯改變時才重畫一次景深位移
    if (Math.abs(WP.camX - PT.lcx) < 5 && Math.abs(WP.camY - PT.lcy) < 5) return;
    ptDraw();
    return;
  }
  const k = dt * 60, parts = PT.parts, ctx = PT.ctx;
  const R = Math.max(80, Math.min(170, PT.W * 0.11)) * PT.rk, R2 = R * R; // 游標（或手機傾斜）影響範圍
  const K = 0.055, F = 6.5;                                       // 彈簧強度、排斥力
  const damp = Math.pow(PT.burst ? 0.985 : 0.84, k);              // 阻尼
  const t = (now - PT.t0) / 1000;
  let energy = 0;
  for (const p of parts) {
    if (t < p.delay) { p.sc = 0; continue; }
    p.sc = Math.min(1, (t - p.delay) / 0.35);
    let ax = 0, ay = 0;
    if (!PT.burst) {
      ax = (p.tx - p.x) * K; ay = (p.ty - p.y) * K;
      const mx = p.x - PT.px, my = p.y - PT.py, d2 = mx * mx + my * my;
      if (d2 < R2) { const d = Math.sqrt(d2) || 1, f = (1 - d / R) * F; ax += mx / d * f; ay += my / d * f; }
    }
    p.vx = (p.vx + ax * k) * damp; p.vy = (p.vy + ay * k) * damp;
    p.x += p.vx * k; p.y += p.vy * k;
    const disp = Math.abs(p.x - p.tx) + Math.abs(p.y - p.ty);
    p.heat += ((disp > 6 ? 1 : 0) - p.heat) * Math.min(1, 0.18 * k); // 離開原位 → 強調色，回來 → 恢復
    energy += disp + Math.abs(p.vx) + Math.abs(p.vy);
  }
  ptDraw();
  if (!PT.burst && t > 3 && now - PT.moved > 800 && energy < parts.length * 0.05) {
    for (const p of parts) { p.x = p.tx; p.y = p.ty; p.vx = p.vy = 0; p.heat = 0; }
    PT.settled = true;
  }
}

function ptBurst(cx, cy) { // 進入時：標題粒子從畫面中心往四周噴開，像是被加速甩到身後
  if (!PT.parts.length) return;
  PT.burst = true; PT.settled = false;
  for (const p of PT.parts) { p.vx += (p.x - cx) * 0.045 + (Math.random() - 0.5) * 2; p.vy += (p.y - cy) * 0.045 + (Math.random() - 0.5) * 2; }
}
function ptStop() { cancelAnimationFrame(PT.raf); PT.raf = 0; PT.parts = []; }

function startParticleText() {
  const intro = $("intro"), canvas = $("ptCanvas");
  if (!intro || !canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  PT.canvas = canvas; PT.ctx = ctx;
  PT.accent = getComputedStyle(document.documentElement).getPropertyValue("--gold-b").trim() || "#d4af37"; // 強調色沿用網站金色
  intro.classList.add("pt-on"); // 原本的文字變透明，改由粒子顯示
  intro.classList.toggle("pt-sub", !PT_MOBILE.matches); // 電腦版：副標題也用粒子；手機版：副標題維持一般文字
  const lf = (spec, txt) => (document.fonts ? document.fonts.load(spec, txt).catch(() => {}) : Promise.resolve());
  const fonts = Promise.race([
    Promise.all([lf("700 40px 'Noto Serif TC'", "麥可傑克森"), lf("700 100px 'Bodoni Moda'", "HIStory"),
                 lf("500 20px 'Noto Sans TC'", "繁體中文生涯時間軸"), lf("italic 500 20px 'Bodoni Moda'", "Michael Jackson: the HIStory Timeline")]),
    new Promise((r) => setTimeout(r, 2200)),
  ]);
  fonts.then(() => {
    if (!introOpen) return;
    try {
      PT.burst = false; PT.px = PT.py = -9999;
      ptBuild();
      PT.t0 = performance.now(); PT.last = PT.t0; PT.moved = PT.t0;
      PT.raf = requestAnimationFrame(ptFrame);
    } catch (err) { intro.classList.remove("pt-on"); return; }
    if (PT.bound) return; // 返回首頁再次啟動時，監聽器不重複綁
    PT.bound = true;
    intro.addEventListener("pointermove", (e) => {
      if (GY.got) return;
      const r = canvas.getBoundingClientRect();
      PT.px = e.clientX - r.left; PT.py = e.clientY - r.top; PT.moved = performance.now(); PT.settled = false;
    });
    intro.addEventListener("pointerleave", () => { if (GY.got) return; PT.px = PT.py = -9999; PT.moved = performance.now(); PT.settled = false; });
    const later = (fn, ms) => { let id; return () => { clearTimeout(id); id = setTimeout(fn, ms); }; };
    const rebuild = later(() => { if (introOpen && PT.raf) { intro.classList.toggle("pt-sub", !PT_MOBILE.matches); ptBuild(); } }, 200);
    window.addEventListener("resize", rebuild);
    intro.addEventListener("scroll", rebuild, { passive: true });
  });
}

/* ---------- 進站畫面：點任何地方，加速前進進入時間軸 ----------
   時間表（毫秒）：0 開始加速（星點拉成光線、多出一大批星點與照片從兩側飛過）、標題粒子噴開
   → 1900 音效重音、速度最快，此時切換到時間軸，進站畫面開始淡出（飛行仍繼續，所以是「穿過去」而不是閃一下）
   → 3000 移除進站畫面。中間只動 opacity／transform，不用 blur、不做大範圍重排，才不會卡。 */
function closeIntroNow() {
  introOpen = false; tlReady = true;
  const i = $("intro");
  if (i) i.hidden = true;
  document.body.classList.remove("intro-open");
  document.documentElement.classList.remove("intro-open");
}
let homeBusy = false;        // 返回首頁的動畫進行中，先不讓使用者再按一次進入
let hideTimer = 0, enteringTimer = 0; // 進入後的收尾計時器，返回首頁時要取消
let pendingHash = "";        // 網址帶 # 時，播完進場動畫再捲到該位置
// 進入時間軸的音效（約 3 秒）。要換音效，換掉 audio/enter.mp3 即可
const enterSound = new Audio("audio/enter.mp3");
enterSound.preload = "auto";
function playEnterSound() {
  enterSound.currentTime = 0;
  const p = enterSound.play();
  if (p) p.catch(() => {}); // 檔案不存在或瀏覽器不給播時，照常進入
}
const ENTER_HIT = 1.9; // 音效重音出現的秒數：畫面在這一刻切到時間軸（換音效時改這裡）
// 依音檔實際播放到的位置等重音，手機出聲稍有延遲也對得上；沒有聲音時改用計時
function waitEnterHit() {
  const t0 = performance.now(), f0 = WP.frames || 0;
  return new Promise((resolve) => {
    const tick = () => {
      const waited = (performance.now() - t0) / 1000;
      const playing = !enterSound.paused && enterSound.currentTime > 0;
      const hit = playing ? enterSound.currentTime >= ENTER_HIT : waited >= ENTER_HIT;
      // 有些手機瀏覽器回報的音檔位置不準（會立刻切走）或一時卡住（畫面沒更新），
      // 所以另外要求：至少飛滿實際時間、且畫出夠多幀；最久等 3.5 秒
      const seen = waited >= ENTER_HIT - 0.3 && (WP.frames || 0) - f0 >= 45;
      if ((seen && (hit || waited >= ENTER_HIT + 0.7)) || waited >= 3.5) resolve();
      else setTimeout(tick, 16);
    };
    tick();
  });
}
function enterSite() {
  if (!introOpen || homeBusy) return;
  const intro = $("intro");
  if (intro.classList.contains("loading")) return; // 還在載入中，先不能進入
  introOpen = false;
  markSeen();
  const reveal = () => {
    document.body.classList.remove("intro-open");
    document.documentElement.classList.remove("intro-open");
    document.body.classList.add("entering");
    if (pendingHash) {
      const target = document.getElementById(pendingHash);
      pendingHash = "";
      if (target) target.scrollIntoView({ block: "start", behavior: "instant" });
    }
    tlReady = true;
    startReveal();
    updateCurrent();
  };
  playEnterSound(); // 必須在點擊當下直接呼叫，手機瀏覽器才允許出聲
  intro.classList.add("leaving");
  warpBoost();
  ptBurst(PT.W / 2, PT.H / 2);
  // 加速飛到音效重音（1.9 秒）；如果資料還沒讀完（手機第一次載入、網路慢），就繼續飛到資料到了（最多等 8 秒）才切換，
  // 這樣時間軸一定是在「進站畫面淡出」的同時才長出來，不會在被蓋住的時候就先播完
  const ready = Promise.race([dataReady, new Promise((r) => setTimeout(r, 8000))]);
  let done = false;
  const finish = () => { // 不再依賴 requestAnimationFrame（部分安卓瀏覽器會暫停它，造成卡在畫面上）；先淡出，再切換，出錯也不會卡住
    if (done) return; done = true;
    if (INTRO_TARGET !== "/") { location.replace(INTRO_TARGET); return; }
    intro.classList.add("out");
    try { reveal(); } catch (err) { console.error(err); }
    hideTimer = setTimeout(() => { intro.hidden = true; ptStop(); warpStop(); }, 1100);
    enteringTimer = setTimeout(() => document.body.classList.remove("entering"), 1250);
  };
  waitEnterHit().then(() => ready.then(finish, finish));
  setTimeout(finish, 9600); // 保險：不論如何最晚這時一定會進入
  setTimeout(ptStop, 1800); // 標題粒子早已淡出，提前停止繪製，把效能留給星空
  const m = document.querySelector("main");
  m.setAttribute("tabindex", "-1");
  m.focus({ preventScroll: true });
}
/* ---------- 返回首頁：進入動畫的反向 ----------
   進站畫面以閃光的亮度淡入蓋住時間軸 → 星空從高速減速 → 標題粒子重新飛來聚合。
   進站畫面完全蓋住後（約 0.55 秒）才把頁面捲回最上方並鎖住捲動，避免看到畫面跳動。 */
function returnHome() {
  const intro = $("intro");
  if (!intro || introOpen || homeBusy) return;
  homeBusy = true;
  enterSound.pause(); // 音效還沒播完就返回首頁時，立刻停掉
  introOpen = true;
  clearTimeout(hideTimer); clearTimeout(enteringTimer);
  document.body.classList.remove("entering");
  ptStop(); warpStop(); // 上一輪若還沒停，先停掉再重新啟動
  const lock = () => {
    document.body.classList.add("intro-open");
    document.documentElement.classList.add("intro-open");
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  intro.classList.remove("out", "leaving");
  showIntroContent(false); // 返回首頁時資源都在快取裡，直接顯示
  intro.hidden = false;
  intro.classList.add("leaving", "arriving", "returning");
  warpStart(); WP.mult = 58;
  gyroSetup();
  startParticleText();
  setTimeout(() => { lock(); intro.classList.remove("leaving"); }, 550);
  setTimeout(() => { intro.classList.remove("arriving", "returning"); homeBusy = false; }, 1500);
  intro.focus({ preventScroll: true });
}
// 首頁全部備妥才顯示：時間軸資料、標題字型、首頁照片（下載、解碼、縮圖都做完）。最多等 12 秒
function introReady() {
  const start = performance.now();
  const lf = (spec, txt) => (document.fonts ? document.fonts.load(spec, txt).catch(() => {}) : Promise.resolve());
  let fontsOk = false;
  Promise.all([lf("700 40px 'Noto Serif TC'", "麥可傑克森"), lf("700 100px 'Bodoni Moda'", "HIStory"),
    lf("500 20px 'Noto Sans TC'", "繁體中文生涯時間軸"), lf("italic 500 20px 'Bodoni Moda'", "Michael Jackson: the HIStory Timeline")])
    .then(() => { fontsOk = true; });
  return new Promise((resolve) => {
    const check = () => {
      // listed：timeline.json 已讀完（時間軸也排好版）並拿到照片清單
      const photosOk = WP.listed && (WP.cards || []).concat(WP.xcards || []).every((c) => !c.url || WP.thumbs.has(c.url));
      if ((fontsOk && photosOk) || performance.now() - start > 12000) setTimeout(resolve, 150);
      else setTimeout(check, 100);
    };
    check();
  });
}
function showIntroContent(fade) {
  $("intro").classList.remove("loading");
  if (!WP.ready) { WP.ready = true; WP.readyAt = fade ? performance.now() : 0; WP.t0 = performance.now(); } // t0：效能偵測從開始播放才算
}

function setupIntro() {
  const intro = $("intro");
  if (!intro || seen()) { if (intro) intro.remove(); closeIntroNow(); return; }
  $("skipBtn").onclick = () => {
    markSeen();
    if (INTRO_TARGET !== "/") { location.replace(INTRO_TARGET); return; }
    closeIntroNow(); ptStop(); warpStop(); intro.remove();
  };
  if ("scrollRestoration" in history) history.scrollRestoration = "manual"; // 重新整理時不要自動捲回上次位置
  if (location.hash) { // 網址帶 # 也先播首頁；把 # 記下來並從網址移除
    try { pendingHash = decodeURIComponent(location.hash.slice(1)); } catch (e) {}
    history.replaceState(null, "", location.pathname + location.search);
  }
  document.body.classList.add("intro-open");
  document.documentElement.classList.add("intro-open");
  intro.addEventListener("click", (e) => { if (!e.target.closest("a, button")) enterSite(); }); // 點畫面任何地方都能進入
  intro.setAttribute("tabindex", "-1");
  intro.focus({ preventScroll: true }); // 把焦點放在進站畫面上（不顯示外框），按 Tab 可選到連結
  document.addEventListener("keydown", (e) => { // 按 Enter 也可以進入
    if (introOpen && e.key === "Enter" && !e.target.closest("a, button")) { e.preventDefault(); enterSite(); }
  });
  warpStart(); gyroSetup();
  introReady().then(() => {
    if (!introOpen) return; // 載入中就已經點進去了
    showIntroContent(true);
    startParticleText();
    setTimeout(enterSite, INTRO_AUTO_MS);
  });
}

/* ---------- 多頁設定 ---------- */
const INTRO_TARGET = "/timeline"; // 動畫播完去哪裡；改成 "/" 就留在主頁
const INTRO_AUTO_MS = 4000;       // 載入完成後幾毫秒自動進入
const RELEASES_URL = "data/releases.json";
const HOME_RELEASES = 6;          // 主頁最多顯示幾張
function seen() { try { return sessionStorage.getItem("mj-intro") === "1"; } catch (e) { return false; } }
function markSeen() { try { sessionStorage.setItem("mj-intro", "1"); } catch (e) {} }

// 共用頁首：左搜尋、中 logo、右三條線選單（所有分頁只改這裡）
const LOGO_SRC = "images/site/logo.png";   // 換成你的 logo 路徑
const ERA_COVERS = {};                     // 指定時期封面，例如 { "時期id": "images/eras/a.jpg" }
(function buildHeader() {
  const head = el("header", "site-head");
  const search = el("input", "head-search");
  search.type = "search"; search.placeholder = "搜尋事件…"; search.setAttribute("aria-label", "搜尋事件");
  search.addEventListener("input", () => {
    const side = $("search");
    if (!side || !DATA) return;
    side.value = search.value;
    side.dispatchEvent(new Event("input"));
  });
  search.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.stopPropagation();
    if (!$("timeline") && search.value.trim()) location.href = "/timeline?q=" + encodeURIComponent(search.value.trim());
    else search.blur();
  });
  if ($("search")) {
    $("search").addEventListener("input", (e) => { if (e.isTrusted) search.value = e.target.value; });
    $("clear").addEventListener("click", () => { search.value = ""; });
  }
  const logo = el("a", "head-logo");
  logo.href = "/"; logo.setAttribute("aria-label", "回首頁");
  const img = el("img");
  img.alt = "麥可傑克森HIStory"; img.src = LOGO_SRC;
  img.onerror = () => { img.onerror = null; img.src = "/apple-touch-icon.png"; };
  logo.append(img);
  const btn = el("button", "menu-btn", "☰");
  btn.type = "button"; btn.setAttribute("aria-label", "分頁選單");
  const nav = el("nav", "site-menu");
  for (const [href, text] of [["/", "首頁"], ["/timeline", "時間軸"], ["/releases", "官方發行"]]) {
    const a = el("a", "", text);
    a.href = href;
    if ((location.pathname.replace(/(index)?\.html$/, "") || "/") === href) a.setAttribute("aria-current", "page");
    nav.append(a);
  }
  const toggle = (on) => { nav.hidden = !on; btn.setAttribute("aria-expanded", String(on)); };
  toggle(false);
  btn.onclick = () => toggle(nav.hidden);
  document.addEventListener("click", (e) => { if (!btn.contains(e.target) && !nav.contains(e.target)) toggle(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") toggle(false); });
  head.append(search, logo, btn, nav);
  document.body.prepend(head);
})();

function openFromUrl() {
  const q = new URLSearchParams(location.search);
  let hash = "";
  try { hash = decodeURIComponent(location.hash.slice(1)); } catch (e) {}
  const era = q.get("era") || hash;
  if (q.get("q")) {
    const s = document.querySelector(".head-search");
    s.value = q.get("q");
    s.dispatchEvent(new Event("input"));
  }
  if (q.has("year")) jumpToYear(Number(q.get("year")));
  else if (q.has("ev")) jumpToEvent(Number(q.get("ev")));
  else if (era) jumpToEra(era);
}

// 主頁：時期橫向大按鈕
function buildEraCards() {
  const box = $("eraCards");
  if (!box) return;
  for (const era of DATA.eras || []) {
    const a = el("a", "era-card");
    a.href = "/timeline?era=" + encodeURIComponent(era.id);
    a.draggable = false;
    const from = dateParts(era.start).y, to = era._hi === Infinity ? 9999 : Math.floor(era._hi / 10000);
    const photos = DATA.year_images || {};
    const year = Object.keys(photos).sort().find((y) => photos[y] && y >= from && y <= to);
    const src = ERA_COVERS[era.id] || photos[year];
    const ic = iconEl(era.icon);
    if (ic) a.append(ic);
    if (src) {
      const img = el("img", "era-cover");
      img.alt = ""; img.loading = "lazy"; img.draggable = false; img.src = src;
      img.onload = () => a.classList.add("has-cover");
      img.onerror = () => img.remove();
      a.prepend(img);
    }
    a.append(el("b", "", era.name_zh || era.name || era.id), el("small", "", era.years || ""));
    box.append(a);
  }
  let x = null, left = 0, moved = false;
  box.addEventListener("pointerdown", (e) => { moved = false; if (e.pointerType === "mouse" && e.button === 0) { x = e.clientX; left = box.scrollLeft; } });
  window.addEventListener("pointermove", (e) => {
    if (x === null) return;
    if (Math.abs(e.clientX - x) > 6) moved = true;
    box.scrollLeft = left - (e.clientX - x);
  });
  window.addEventListener("pointerup", () => { x = null; });
  box.addEventListener("click", (e) => { if (moved) e.preventDefault(); });
  box.addEventListener("wheel", (e) => {
    const d = e.deltaY, max = box.scrollWidth - box.clientWidth;
    if (Math.abs(e.deltaX) > Math.abs(d) || (d < 0 && box.scrollLeft <= 0) || (d > 0 && box.scrollLeft >= max - 1)) return;
    e.preventDefault();
    box.scrollLeft += d;
  }, { passive: false });
}

// 官方發行（主頁與 /releases 共用）
async function buildReleases() {
  const box = $("releases");
  if (!box) return;
  let list = [];
  try { const r = await fetch(RELEASES_URL); if (r.ok) list = await r.json(); } catch (e) {}
  list = (Array.isArray(list) ? list : []).filter((x) => x && x.title)
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const tabs = el("div", "rel-tabs"), grid = el("div", "rel-grid");
  const show = (type, tab) => {
    for (const t of tabs.children) t.setAttribute("aria-pressed", String(t === tab));
    let items = list.filter((x) => !type || x.type === type);
    if (box.dataset.home !== undefined) items = items.slice(0, HOME_RELEASES);
    grid.replaceChildren(...items.map((x) => {
      const card = el(x.url ? "a" : "div", "rel-card");
      if (x.url) { card.href = x.url; card.target = "_blank"; card.rel = "noopener"; }
      if (x.image) {
        const img = el("img");
        img.loading = "lazy"; img.alt = ""; img.src = x.image;
        img.onerror = () => img.remove();
        card.append(img);
      }
      card.append(el("b", "", x.title));
      if (x.date) card.append(el("small", "", dateLabel(x.date)));
      return card;
    }));
    if (!items.length) grid.append(el("p", "empty", "目前還沒有資料。"));
  };
  for (const [type, name] of [["", "全部"], ["merch", "周邊"], ["album", "專輯"], ["video", "影片"]]) {
    const t = el("button", "chip", name);
    t.type = "button";
    t.onclick = () => show(type, t);
    tabs.append(t);
  }
  box.append(tabs, grid);
  show("", tabs.firstChild);
}

async function init() {
  const pending = fetch("data/timeline.json"); // 先開始讀資料，不要等進站畫面準備好
  setupIntro();
  applyTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  $("themeToggle").onclick = toggleTheme;
  $("homeBtn").onclick = () => { location.href = "/"; };
  $("fabToggle").onclick = () => { // 收合／展開右下角按鈕；每次打開網頁預設展開
    const closed = $("fab").classList.toggle("closed"), t = $("fabToggle");
    t.textContent = closed ? "☰" : "×";
    t.setAttribute("aria-expanded", String(!closed));
    t.setAttribute("aria-label", closed ? "展開按鈕" : "收合按鈕");
  };
  $("lightbox").addEventListener("click", closeLightbox);
  try {
    const res = await pending;
    if (!res.ok) throw new Error("HTTP " + res.status);
    DATA = await res.json();
  } catch (err) {
    const box = el("div", "err");
    box.append(el("p", "", "無法讀取 data/timeline.json。"),
      el("p", "", "可能原因：1) 直接雙擊開啟 index.html（請改用本機伺服器）；2) JSON 格式有誤（常見是漏掉逗號或引號）。錯誤訊息：" + err.message));
    document.querySelector("main").append(box);
    dataDone();
    return;
  }
  normalizeTags();
  normalizeEras();
  applySite();
  buildQuote();
  buildRecent();
  buildToday();
  setupToTop();
  setupFeedback();
  setupSmoothWheel();
  if ($("yearSlot")) buildYearStrip();
  buildEraCards();
  buildReleases();
  if ($("timeline")) {
    buildControls();
    render();
    setBarHeight();
    setupScrubber();
    openFromUrl();
  }
  dataDone();
}
init();

/* ---------- 加入主畫面 ----------
   Android／電腦版 Chrome、Edge：直接跳出安裝視窗。
   iPhone／iPad 與 App 內建瀏覽器不允許網頁自動加入，改為顯示操作步驟。 */
(function setupAddToHome() {
  const btn = document.getElementById("a2hsBtn");
  if (!btn) return;
  if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) return; // 已經是從主畫面開啟
  const ua = navigator.userAgent;
  const inApp = /FBAN|FBAV|Instagram|Line\/|Barcelona|Threads/i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let deferred = null;
  btn.hidden = false;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; });
  window.addEventListener("appinstalled", () => { btn.hidden = true; });
  btn.addEventListener("click", async (e) => {
    e.stopPropagation(); // 不要同時進入時間軸
    if (deferred) {
      const ev = deferred; deferred = null; // 安裝視窗只能叫出一次
      ev.prompt();
      return;
    }
    if (inApp) alert("請先點右上角的「⋯」選單，改用 Safari 或 Chrome 開啟本頁，再按一次「加入主畫面」。");
    else if (ios) alert("請點瀏覽器的「分享」按鈕，往下找到「加入主畫面」，再按「加入」。");
    else alert("請打開瀏覽器選單，選擇「加到主畫面」或「安裝應用程式」。");
  });
})();

/* ---------- 圖片保護：停用右鍵選單、長按選單與拖曳存圖 ----------
   搜尋框保留右鍵／長按選單，才能貼上文字。 */
const inField = (node) => !!(node && node.closest && node.closest("input, textarea"));
document.addEventListener("contextmenu", (e) => {
  if (inField(e.target)) return;
  // 手機長按文字要能選取複製，所以觸控時只擋圖片和連結
  if (e.pointerType === "touch" && !e.target.closest("img, canvas, .shot, .ys-item, .lightbox, a")) return;
  e.preventDefault();
});
document.addEventListener("dragstart", (e) => {
  if (e.target.nodeName === "IMG" || e.target.nodeName === "A") e.preventDefault();
});

/* ---------- 複製文字時，自動附上網站名稱和網址 ---------- */
const COPY_NAME = "麥可傑克森HIStory｜繁體中文生涯時間軸";
const COPY_URL = "https://mjhistory-tw.vercel.app/"; // 換網址時改這裡
document.addEventListener("copy", (e) => {
  if (inField(document.activeElement)) return; // 搜尋框裡的文字照原樣複製
  const text = String(window.getSelection() || "");
  if (!text.trim() || !e.clipboardData) return;
  e.clipboardData.setData("text/plain", `${text}\n\n來源：${COPY_NAME}\n${COPY_URL}`);
  e.preventDefault();
});
