/* 專輯銷量頁：資料在 data/albums.json */
(function () {
  const page = document.getElementById("salesPage");
  const bar = page.querySelector(".ys-bar");
  const chart = page.querySelector(".sales-chart");
  const info = page.querySelector(".sales-info");
  const make = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const has = (a) => typeof a.sales === "number";

  function select(a, btn, label) {
    for (const b of chart.children) b.setAttribute("aria-pressed", String(b === btn));
    const [y, m, d] = a.date.split("-").map(Number);
    info.replaceChildren(
      make("h3", "", a.title),
      make("p", "sales-date", `${y}年${m}月${d}日發行`),
      make("p", "sales-num", `${label}：${has(a) ? a.sales + "M" : "資料待補"}`)
    );
    const list = make("ul");
    for (const [name, peak, note] of a.charts || []) {
      const li = make("li", "", `${name}　${peak}`);
      if (note) li.append(make("small", "", `（${note}）`));
      list.append(li);
    }
    info.append(list);
  }

  let data = null;
  async function load() {
    try {
      if (!data) {
        const res = await fetch("data/albums.json");
        if (!res.ok) throw new Error(res.status);
        data = await res.json();
      }
      const max = Math.max(1, ...data.albums.map((a) => a.sales || 0));
      chart.replaceChildren(); // 每次進來都重畫，動畫才會重播
      chart.scrollLeft = 0; bar.value = 0;
      info.replaceChildren(make("p", "", "點擊直條查看專輯資訊"));
      for (const a of data.albums) {
        const btn = make("button", "sales-col" + (has(a) ? "" : " empty"));
        btn.type = "button";
        btn.setAttribute("aria-pressed", "false");
        const area = make("span", "sales-area");
        const bar = make("span", "sales-bar");
        bar.style.height = has(a) ? `${(a.sales / max) * 88}%` : "24px";
        area.append(make("span", "sales-val", has(a) ? a.sales + "M" : "待補"), bar);
        btn.append(area, make("span", "sales-name", a.title), make("span", "sales-year", a.date.slice(0, 4)));
        btn.style.setProperty("--i", chart.children.length); // 由左到右依序長出來
        if (has(a)) countUp(area.firstChild, a.sales, chart.children.length * 70);
        btn.onclick = () => select(a, btn, data.sales_label || "銷量");
        chart.append(btn);
      }
      page.querySelector(".sales-note").textContent = data.note || "";
    } catch (e) {
      chart.textContent = "專輯資料載入失敗，請稍後再試。";
    }
  }

  // 數字跟著直條一起往上跳
  function countUp(node, end, delay) {
    const start = performance.now() + delay;
    node.textContent = "0.0M";
    const tick = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / 1100));
      node.textContent = t < 1 ? (end * (1 - Math.pow(1 - t, 3))).toFixed(1) + "M" : end + "M";
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // 卷軸與直方圖互相同步
  const range = () => chart.scrollWidth - chart.clientWidth;
  bar.addEventListener("input", () => { chart.scrollLeft = (bar.value / 999) * range(); });
  chart.addEventListener("scroll", () => { bar.value = range() > 0 ? Math.round((chart.scrollLeft / range()) * 999) : 0; }, { passive: true });

  // 網址是 #album 就顯示排行頁；瀏覽器的上一頁、下一頁也適用
  let savedY = 0;
  function route() {
    const on = location.hash === "#album";
    if (on === !page.hidden) return;
    if (on) savedY = window.scrollY;
    page.hidden = !on;
    document.body.classList.toggle("sales-open", on);
    if (on) { page.scrollTop = 0; load(); }
    else requestAnimationFrame(() => window.scrollTo({ top: savedY, behavior: "instant" })); // 回到原本的位置
  }
  const openBtn = document.getElementById("salesBtn");
  openBtn.addEventListener("click", () => {
    if (document.body.classList.contains("panel-open")) document.getElementById("panelClose").click();
  });
  const back = () => history.back();
  page.querySelector(".sales-back").addEventListener("click", back);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !page.hidden) back(); });
  window.addEventListener("hashchange", route);
  window.addEventListener("popstate", route);
})();
