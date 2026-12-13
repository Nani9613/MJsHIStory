// 網站程式：讀取 data/timeline.json，產生時間軸、篩選與搜尋。一般情況不需要修改此檔。
let DATA = null;
const activeCats = new Set(); // 目前選取的分類（空 = 全部顯示）
const navLinks = {};          // era id -> 導覽連結
let query = "";
let ticking = false;
let io = null;                // 捲動進場動畫的觀察器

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

function matches(ev) {
  if (activeCats.size && !activeCats.has(ev.category)) return false;
  if (!query) return true;
  const cat = DATA.categories[ev.category];
  const text = [ev.title_zh, ev.title, ev.category, cat && cat.name_zh, ev.source, dateLabel(ev.date), ev.date]
    .join(" ").toLowerCase();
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

function buildEra(era) {
  const li = el("li", "era-mark reveal");
  li.id = era.id;
  li.append(el("div", "era-yrs", era.years));
  const name = el("div", "era-name", era.name_zh || era.name);
  if (era.name_zh) name.append(el("i", "", era.name));
  li.append(name);
  return li;
}

function buildEvent(ev, showYear) {
  const cat = DATA.categories[ev.category] || { name_zh: ev.category, color: "#999" };
  const li = el("li", "ev reveal");
  li.style.setProperty("--c", cat.color);

  // 左側日期：年份大字，月日小字（沒有的就不顯示）
  const p = dateParts(ev.date);
  const t = el("time", showYear ? "date" : "date same");
  t.dateTime = ev.date;
  if (showYear) t.append(el("span", "y", String(p.y)));
  const md = p.d ? `${p.m}月${p.d}日` : p.m ? `${p.m}月` : "";
  if (md) t.append(el("span", "md", md));

  // 主標題：中文為主（沒填中文才用英文）
  const h3 = el("h3");
  const btn = el("button", "title-btn", ev.title_zh || ev.title);
  btn.type = "button";
  btn.setAttribute("aria-expanded", "false");
  h3.append(btn);

  // 展開區：英文名稱、圖片、分類與來源
  const wrap = el("div", "wrap");
  if (ev.title_zh && ev.title) wrap.append(el("p", "en", ev.title));
  if (ev.image) {
    const img = el("img");
    img.src = ev.image;
    img.alt = ev.title_zh || ev.title;
    img.loading = "lazy";
    img.onerror = () => img.remove(); // 圖片讀不到就隱藏，不顯示破圖
    wrap.append(img);
  }
  const meta = el("div", "meta");
  const tag = el("span", "tag", cat.name_zh);
  tag.style.setProperty("--c", cat.color);
  meta.append(tag);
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

  // 點一下展開／收合（手機用；電腦滑鼠移上去也會自動展開）
  li.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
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
  let prevYear = null; // 同一年份的事件，只在第一筆標示年份
  for (const era of DATA.eras) {
    const list = DATA.events
      .filter((e) => e.era === era.id && matches(e))
      .sort((a, b) => dateKey(a.date) - dateKey(b.date));
    navLinks[era.id].classList.toggle("off", !list.length);
    if (!list.length) continue;
    shown += list.length;
    ul.append(buildEra(era));
    for (const ev of list) {
      const p = dateParts(ev.date);
      // 只有「有月份」的事件才會省略年份；只有年份的事件一定要顯示年份
      ul.append(buildEvent(ev, !(p.y === prevYear && p.m)));
      prevYear = p.y;
    }
  }
  if (shown) root.append(ul);
  else root.append(el("p", "empty", "找不到符合的事件。試試其他關鍵字，或取消分類篩選。"));
  $("count").textContent = `顯示 ${shown} / ${DATA.events.length} 筆事件`;
  $("clear").hidden = !(activeCats.size || query);
  updateCurrentEra();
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

// 捲動時，導覽自動標示目前所在的時期
function updateCurrentEra() {
  let cur = null;
  for (const m of document.querySelectorAll(".era-mark")) {
    if (m.getBoundingClientRect().top < window.innerHeight * 0.4) cur = m.id;
    else break;
  }
  for (const [id, a] of Object.entries(navLinks)) a.classList.toggle("cur", id === cur);
}
window.addEventListener("scroll", () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => { ticking = false; updateCurrentEra(); });
}, { passive: true });

function buildControls() {
  const nav = $("eraNav");
  for (const era of DATA.eras) {
    const a = el("a", "", era.name_zh || era.name);
    a.append(el("small", "", era.years));
    a.href = "#" + era.id;
    nav.append(a);
    navLinks[era.id] = a;
  }
  const chips = $("catChips");
  const buttons = [];
  for (const [key, cat] of Object.entries(DATA.categories)) {
    const b = el("button", "chip", cat.name_zh);
    b.type = "button";
    b.style.setProperty("--c", cat.color);
    b.setAttribute("aria-pressed", "false");
    b.onclick = () => {
      activeCats.has(key) ? activeCats.delete(key) : activeCats.add(key);
      b.classList.toggle("on", activeCats.has(key));
      b.setAttribute("aria-pressed", activeCats.has(key));
      render();
    };
    buttons.push(b);
    chips.append(b);
  }
  $("search").addEventListener("input", (e) => { query = e.target.value.trim().toLowerCase(); render(); });
  $("clear").onclick = () => {
    activeCats.clear(); query = ""; $("search").value = "";
    buttons.forEach((b) => { b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); });
    render();
  };
}

async function init() {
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
  buildControls();
  render();
}
init();
