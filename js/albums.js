/* 專輯銷量頁：資料在 data/albums.json */
(function () {
  const openBtn = document.getElementById("salesBtn");
  const page = document.getElementById("salesPage");
  if (!openBtn || !page) return;
  const chart = page.querySelector(".sales-chart");
  const info = page.querySelector(".sales-info");
  let loaded = false;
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

  async function load() {
    if (loaded) return;
    try {
      const res = await fetch("data/albums.json");
      if (!res.ok) throw new Error(res.status);
      const data = await res.json();
      const max = Math.max(1, ...data.albums.map((a) => a.sales || 0));
      chart.replaceChildren();
      for (const a of data.albums) {
        const btn = make("button", "sales-col" + (has(a) ? "" : " empty"));
        btn.type = "button";
        btn.setAttribute("aria-pressed", "false");
        const area = make("span", "sales-area");
        const bar = make("span", "sales-bar");
        bar.style.height = has(a) ? `${(a.sales / max) * 88}%` : "24px";
        area.append(make("span", "sales-val", has(a) ? a.sales + "M" : "待補"), bar);
        btn.append(area, make("span", "sales-name", a.title), make("span", "sales-year", a.date.slice(0, 4)));
        btn.onclick = () => select(a, btn, data.sales_label || "銷量");
        chart.append(btn);
      }
      page.querySelector(".sales-note").textContent = data.note || "";
      loaded = true;
    } catch (e) {
      chart.textContent = "專輯資料載入失敗，請稍後再試。";
    }
  }

  function show(on) {
    page.hidden = !on;
    document.body.classList.toggle("sales-open", on);
    if (on) { load(); page.querySelector(".sales-back").focus(); }
    else openBtn.focus({ preventScroll: true });
  }
  openBtn.onclick = () => {
    if (document.body.classList.contains("panel-open")) document.getElementById("panelClose").click();
    history.pushState({ sales: true }, "");
    show(true);
  };
  const back = () => history.back(); // 與瀏覽器的「上一頁」走同一條路
  page.querySelector(".sales-back").onclick = back;
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !page.hidden) back(); });
  window.addEventListener("popstate", (e) => show(!!(e.state && e.state.sales)));
})();
