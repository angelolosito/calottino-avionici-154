const CACHE_KEY = "calottino-site-data-2";

let siteData;
let memberRows = [];
let movementView = "vendite";
let showAllMovements = false;

const euro = new Intl.NumberFormat("it-IT", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 2,
  useGrouping: "always",
});

const integer = new Intl.NumberFormat("it-IT", {
  maximumFractionDigits: 0,
  useGrouping: "always",
});

document.addEventListener("DOMContentLoaded", init);

async function init() {
  document.querySelector("#reloadDataButton")?.addEventListener("click", () => window.location.reload());

  bindEvents();
  showView();

  try {
    siteData = await window.loadSheetData();
    saveCachedData(siteData);
    memberRows = siteData.excel.people.rows;
    hideDataBanner();
    renderAll();
  } catch (error) {
    loadCachedData(error);
  }
}

// Usato dopo ogni registrazione: rilegge il foglio e ridisegna la pagina.
async function reloadData() {
  siteData = await window.loadSheetData();
  saveCachedData(siteData);
  memberRows = siteData.excel.people.rows;
  hideDataBanner();
  renderAll();
}

window.calottino = { reload: reloadData, get data() { return siteData?.excel; } };

function loadCachedData(error) {
  const cached = readCachedData();
  if (!cached) {
    showDataBanner(
      "Impossibile caricare i dati. Controlla la connessione e ricarica la pagina quando torna internet.",
    );
    return;
  }

  try {
    siteData = JSON.parse(cached);
    memberRows = siteData.excel.people.rows;
    renderAll();
    showDataBanner(
      `Dati online non raggiungibili (${error.message}). Sto mostrando l'ultimo aggiornamento salvato su questo dispositivo.`,
      "warning",
    );
  } catch {
    clearCachedData();
    showDataBanner(
      "Impossibile caricare i dati. Controlla la connessione e ricarica la pagina quando torna internet.",
    );
  }
}

function saveCachedData(data) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    // Il sito resta pienamente leggibile anche se il browser blocca la cache locale.
  }
}

function readCachedData() {
  try {
    return localStorage.getItem(CACHE_KEY);
  } catch {
    return null;
  }
}

function clearCachedData() {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // Nessuna azione necessaria.
  }
}

function showDataBanner(message, tone = "error") {
  const banner = document.querySelector("#dataBanner");
  banner.hidden = false;
  banner.className = `data-banner data-banner-${tone}`;
  banner.querySelector("span").textContent = message;
}

function hideDataBanner() {
  const banner = document.querySelector("#dataBanner");
  banner.hidden = true;
}

function matches(row, query) {
  return Object.entries(row).some(([key, value]) => key !== "_riga" && String(value ?? "").toLowerCase().includes(query));
}

function bindEvents() {
  document.querySelector("#memberSearch").addEventListener("input", renderPeople);
  document.querySelector("#movementSearch").addEventListener("input", renderMovements);
  document.querySelector("#movementMore").addEventListener("click", () => {
    showAllMovements = true;
    renderMovements();
  });

  const tabs = [...document.querySelectorAll("#movementTabs [data-vista]")];
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => showMovements(tab.dataset.vista));
    tab.addEventListener("keydown", (event) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const next = tabs[(index + step + tabs.length) % tabs.length];
      next.focus();
      next.click();
    });
  });

  window.addEventListener("hashchange", () => {
    showView();
    window.scrollTo(0, 0);
    document.querySelector(".view:not([hidden]) h1").focus({ preventScroll: true });
  });

  // I grafici si disegnano sulla larghezza vera, così i testi restano leggibili.
  let width = window.innerWidth;
  window.addEventListener("resize", () => {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    if (siteData) renderCharts(siteData.excel);
  });
}

// Una sezione alla volta, scelta dalla barra in basso. I vecchi indirizzi continuano a funzionare.
const OLD_VIEWS = { andamento: "patch", regole: "patch" };

function showView() {
  const asked = window.location.hash.slice(1);
  const name = OLD_VIEWS[asked] || asked;
  const views = [...document.querySelectorAll("[data-view]")];
  const current = views.some((view) => view.dataset.view === name) ? name : "cassa";
  views.forEach((view) => { view.hidden = view.dataset.view !== current; });
  document.querySelectorAll("[data-nav]").forEach((link) => {
    if (link.dataset.nav === current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (siteData) renderCharts(siteData.excel);
}

function showMovements(view) {
  movementView = view;
  showAllMovements = false;
  document.querySelector("#movementSearch").value = "";
  renderMovements();
}

function renderAll() {
  const excel = siteData.excel;
  document.querySelector("#updatedAt").textContent = formatDateTime(siteData.sources.excel.modifiedAt);
  renderCash(excel.summary);
  renderStock(excel.summary);
  renderTodo(excel);
  renderMovements();
  renderPeople();
  renderCharts(excel);
}

const ledgerRow = (label, value, note = "", total = false) => `
  <div class="ledger-row${total ? " is-total" : ""}">
    <span>${label}${note ? `<small>${escapeHtml(note)}</small>` : ""}</span>
    <strong>${escapeHtml(value)}</strong>
  </div>`;

const signed = (value) => `${value < 0 ? "−" : "+"}${euro.format(Math.abs(value))}`;

// Le voci sommate danno esattamente la cassa mostrata in alto.
function renderCash(s) {
  document.querySelector("#cashHero").textContent = euro.format(s.cashAvailable);
  document.querySelector("#cashNote").textContent = s.advancesOutstanding
    ? `Soldi disponibili adesso, di cui ${euro.format(s.advancesOutstanding)} da restituire`
    : "Soldi disponibili adesso";
  const rows = [
    ledgerRow("Quote dei soci", signed(s.duesCollected)),
    ledgerRow("Vendite di patch", signed(s.patchRevenue)),
  ];
  if (s.cashHeldBySellers) rows.push(ledgerRow("Ancora in mano ai venditori", signed(s.patchRevenueInCash - s.patchRevenue)));
  if (s.advancesReceived) rows.push(ledgerRow("Anticipi ricevuti", signed(s.advancesReceived)));
  rows.push(
    ledgerRow("Acquisto delle patch", signed(-s.patchPurchaseCost)),
    ledgerRow("Spese di categoria", signed(-s.categoryExpenses), "Già tolti i soldi raccolti"),
    ledgerRow("In cassa", euro.format(s.cashAvailable), "", true),
  );
  document.querySelector("#flowList").innerHTML = rows.join("");
}

function renderStock(s) {
  document.querySelector("#stockHero").textContent = integer.format(s.patchAvailable);
  document.querySelector("#stockNote").textContent = s.patchEntrusted
    ? `Patch disponibili: ${integer.format(s.patchInStock)} in magazzino e ${integer.format(s.patchEntrusted)} affidate ai venditori`
    : "Patch disponibili, tutte in magazzino";
  const parts = [["sold", "Vendute", s.patchSold], ["gift", "Regalate", s.patchGifted], ["left", "Disponibili", Math.max(s.patchAvailable, 0)]];
  document.querySelector("#stockBar").innerHTML = `
    <div class="stock" aria-hidden="true">${parts.filter(([, , n]) => n > 0).map(([key, , n]) => `<i class="k-${key}" style="flex:${n}"></i>`).join("")}</div>
    <div class="ledger">
      ${parts.map(([key, label, n]) => ledgerRow(`<i class="key k-${key}"></i>${label}`, integer.format(n))).join("")}
      ${ledgerRow("Acquistate in tutto", integer.format(s.patchPurchased), "", true)}
    </div>`;
  document.querySelector("#priceList").innerHTML = [
    ledgerRow("Patch per gli esterni", euro.format(s.priceExternal)),
    ledgerRow("Patch per gli interni", euro.format(s.priceInternal)),
    ledgerRow("Quanto ci costa una patch", euro.format(s.patchUnitCost)),
    ledgerRow("Quota di iscrizione", euro.format(s.memberFee), "Comprende due patch in omaggio"),
  ].join("");
  document.querySelector("#monthlyText").textContent =
    `In tutto ${euro.format(s.patchRevenue)} incassati: ${euro.format(s.patchRevenueExternal)} dagli esterni e ${euro.format(s.patchRevenueInternal)} dagli interni.`;
}

const byDateDesc = (field) => (a, b) => (parseItDate(b[field]) || 0) - (parseItDate(a[field]) || 0) || b._riga - a._riga;
const isGift = (row) => String(row.Tipo ?? "").startsWith("Omaggio");

const patches = (n) => `${integer.format(toAmount(n))} patch`;
const joined = (parts) => parts.filter(Boolean).join(", ");
const total = (rows, field) => rows.reduce((sum, row) => sum + toAmount(row[field]), 0);
const isPaid = (row) => String(row["Stato pagamento"] ?? "").toLowerCase() === "pagato";

// Per ogni tipo: quali righe, come si leggono e cosa si registra dal tasto in fondo.
const MOVEMENTS = {
  vendite: {
    title: "Vendite",
    date: "Data",
    rows: (excel) => excel.sales.rows.filter((row) => !isGift(row)),
    text: (s) => `${integer.format(s.patchSold)} patch vendute, ${euro.format(s.patchRevenue)} incassati.`,
    month: (rows) => euro.format(total(rows, "Ricavo")),
    item: (row) => ({
      name: row.Acquirente,
      meta: joined([`${patches(row["Quantità"])} a ${euro.format(toAmount(row["Prezzo unitario"]))}`, row.Metodo, row.Venditore && `tramite ${row.Venditore}`]),
      note: row.Note,
      end: euro.format(toAmount(row.Ricavo)),
      open: isYesValue(row["Incassato?"]) ? "" : "Da incassare",
    }),
    empty: "Nessuna vendita registrata.",
    record: ["vendita", "Registra una vendita"],
  },
  omaggi: {
    title: "Omaggi",
    date: "Data",
    rows: (excel) => excel.sales.rows.filter(isGift),
    text: (s) => `${integer.format(s.patchGifted)} patch regalate. Due patch a ogni socio sono comprese nella quota.`,
    month: (rows) => patches(total(rows, "Quantità")),
    item: (row) => ({
      name: row.Acquirente,
      meta: joined([row.Tipo, `costo ${euro.format(toAmount(row["Costo stimato"]))}`]),
      note: row.Note,
      end: patches(row["Quantità"]),
    }),
    empty: "Nessun omaggio registrato.",
    record: ["omaggio", "Registra un omaggio"],
  },
  riordini: {
    title: "Riordini",
    date: "Data",
    rows: (excel) => excel.purchases.rows,
    text: (s) => `${integer.format(s.patchPurchased)} patch ordinate, ${euro.format(s.patchPurchaseCost)} pagati ai fornitori.`,
    month: (rows) => euro.format(total(rows, "Costo totale")),
    item: (row) => ({
      name: row.Fornitore,
      meta: joined([row["Lotto / Descrizione"], `${patches(row["Quantità"])} a ${euro.format(toAmount(row["Costo unitario"]))}`, row["Pagato da"] && `pagato da ${row["Pagato da"]}`]),
      note: row.Note,
      end: euro.format(toAmount(row["Costo totale"])),
      open: isPaid(row) ? "" : row["Stato pagamento"] || "Da pagare",
    }),
    empty: "Nessun riordino registrato.",
    record: ["riordino", "Registra un riordino"],
  },
  spese: {
    title: "Spese",
    date: "Data",
    rows: (excel) => excel.expenses.rows,
    text: (s) => `${euro.format(s.categoryExpenses)} di spese, già tolti i soldi raccolti (in verde).`,
    month: (rows) => signed(-total(rows.filter((row) => isYesValue(row["Approvata?"])), "Importo")),
    item: (row) => ({
      name: row.Descrizione || row.Categoria,
      meta: joined([row.Categoria, row["Pagato da"] && `${toAmount(row.Importo) < 0 ? "da" : "pagata da"} ${row["Pagato da"]}`, row.Metodo]),
      note: row.Note,
      end: signed(-toAmount(row.Importo)),
      income: toAmount(row.Importo) < 0,
      open: isYesValue(row["Approvata?"]) ? "" : "Non approvata",
    }),
    empty: "Nessuna spesa registrata.",
    record: ["spesa", "Registra una spesa"],
  },
  affidamenti: {
    title: "Affidate",
    date: "Data affidamento",
    rows: (excel) => excel.assignments?.rows || [],
    text: (s) => `Patch date a chi le vende per noi: ${integer.format(s.patchEntrusted || 0)} ancora in giro, ${euro.format(s.cashHeldBySellers || 0)} da versare.`,
    month: (rows) => patches(total(rows, "Quantità affidata")),
    item: (row) => ({
      name: row.Venditore,
      meta: joined([
        `${integer.format(toAmount(row["Quantità affidata"]))} affidate`,
        `${integer.format(row["Quantità venduta"])} vendute`,
        toAmount(row["Quantità restituita"]) && `${integer.format(toAmount(row["Quantità restituita"]))} restituite`,
        `${euro.format(toAmount(row["Versato in cassa"]))} versati`,
      ]),
      note: row["Stato / Note"],
      end: euro.format(row["Incasso vendite"]),
      open: row.Stato === "Chiuso" ? "" : row["Denaro da versare"] > 0 ? `${euro.format(row["Denaro da versare"])} da versare` : `${integer.format(row["Patch ancora affidate"])} ancora affidate`,
    }),
    empty: "Nessuna patch affidata a venditori.",
  },
};

const FIRST_ROWS = 12;

function renderMovements() {
  if (!siteData) return;
  const excel = siteData.excel;
  const view = MOVEMENTS[movementView];
  const query = document.querySelector("#movementSearch").value.trim().toLowerCase();
  document.querySelectorAll("#movementTabs [data-vista]").forEach((tab) => {
    const active = tab.dataset.vista === movementView;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  document.querySelector("#movementPanel").setAttribute("aria-labelledby", `tab-${movementView}`);
  document.querySelector("#movementText").textContent = view.text(excel.summary);

  const rows = view.rows(excel).filter((row) => !query || matches(row, query)).sort(byDateDesc(view.date));
  const visible = showAllMovements || query ? rows : rows.slice(0, FIRST_ROWS);
  const monthOf = (row) => {
    const date = parseItDate(row[view.date]);
    return date ? date.toLocaleDateString("it-IT", { month: "long", year: "numeric" }) : "Senza data";
  };
  let month = "";
  document.querySelector("#movementList").innerHTML = visible.length
    ? visible.map((row) => {
      const date = parseItDate(row[view.date]);
      const label = monthOf(row);
      const head = label === month ? "" : `<h2 class="month">${escapeHtml(label[0].toUpperCase() + label.slice(1))}<span>${escapeHtml(view.month(rows.filter((r) => monthOf(r) === label)))}</span></h2>`;
      month = label;
      const item = view.item(row);
      return `${head}
        <div class="item">
          <span class="item-day">${date ? shortDate(date) : ""}</span>
          <div>
            <div class="item-name">${escapeHtml(item.name ?? "")}</div>
            <div class="item-meta">${escapeHtml(item.meta)}</div>
            ${item.open ? `<span class="tag tag-open">${escapeHtml(item.open)}</span>` : ""}
          </div>
          <div class="item-end${item.income ? " is-in" : ""}">${escapeHtml(item.end)}</div>
          ${item.note ? `<div class="item-meta item-note">${escapeHtml(item.note)}</div>` : ""}
        </div>`;
    }).join("")
    : `<p class="empty">${query ? "Nessun movimento trovato." : view.empty}</p>`;

  const more = document.querySelector("#movementMore");
  more.hidden = visible.length === rows.length;
  more.textContent = `Mostra tutti (${integer.format(rows.length)})`;
  const record = document.querySelector("#movementRecord");
  record.hidden = !view.record;
  if (view.record) [record.dataset.registra, record.textContent] = view.record;
}

// Quello che resta aperto: soldi da incassare o da pagare, quote e omaggi mancanti.
function renderTodo(excel) {
  const items = [];
  excel.sales.rows.filter((row) => !isGift(row) && !isYesValue(row["Incassato?"])).forEach((row) => {
    items.push({ text: `${row.Acquirente}: vendita del ${row.Data} da incassare`, value: euro.format(toAmount(row.Ricavo)), action: "incassa", row: row._riga, name: row.Acquirente, label: "Incassata" });
  });
  excel.purchases.rows.filter((row) => String(row["Stato pagamento"] ?? "").toLowerCase() !== "pagato").forEach((row) => {
    items.push({ text: `Riordino del ${row.Data} da ${row.Fornitore} da pagare`, value: euro.format(toAmount(row["Costo totale"])), action: "paga", row: row._riga, name: row.Fornitore, label: "Pagato" });
  });
  excel.people.rows.forEach((row) => {
    const name = row["Nome / Cognome"];
    if (toAmount(row["Quota pagata"]) < toAmount(row["Quota dovuta"])) {
      items.push({ text: `${name}: quota da pagare`, value: euro.format(toAmount(row["Quota dovuta"]) - toAmount(row["Quota pagata"])), action: "socio", name, label: "Pagata" });
    }
    if (!row["Patch omaggio"]) items.push({ text: `${name}: patch omaggio da consegnare`, value: "2 patch", action: "omaggio", name, label: "Consegnate" });
  });
  excel.assignments.rows.filter((row) => row.Stato !== "Chiuso").forEach((row) => {
    items.push({ text: `${row.Venditore}: ${integer.format(row["Patch ancora affidate"])} patch ancora affidate`, value: euro.format(row["Denaro da versare"]) });
  });
  const count = document.querySelector("#todoCount");
  count.hidden = !items.length;
  count.textContent = items.length;
  document.querySelector("#todoList").innerHTML = items.length
    ? items.map((item) => `
      <div class="todo-item">
        <span>${escapeHtml(item.text)}</span>
        <strong>${escapeHtml(item.value)}</strong>
        ${item.action ? `<button type="button" class="todo-action" data-sospeso="${item.action}" data-riga="${item.row || ""}" data-nome="${escapeHtml(item.name)}">${item.label}</button>` : ""}
      </div>`).join("")
    : `<p class="empty">Niente in sospeso: quote, omaggi, incassi e pagamenti sono a posto.</p>`;
}

function renderPeople() {
  if (!siteData) return;
  const query = document.querySelector("#memberSearch").value.trim().toLowerCase();
  const s = siteData.excel.summary;
  document.querySelector("#membersHero").textContent = `${integer.format(s.membersPaid)} su ${integer.format(s.membersTotal)}`;
  document.querySelector("#membersText").textContent = s.membersPaid === s.membersTotal
    ? "Tutti in regola con la quota"
    : `In regola con la quota, mancano ${euro.format(s.duesRemaining)}`;
  const rows = memberRows.filter((row) => !query || matches(row, query));
  document.querySelector("#peopleList").innerHTML = rows.length
    ? rows.map((row) => {
      const paid = row.Stato === "Pagata";
      const gifts = toAmount(row["Patch omaggio"]);
      return `
        <div class="item person">
          <div class="item-name">${escapeHtml(row["Nome / Cognome"] ?? "")}</div>
          <div class="person-tags">
            <span class="tag${paid ? "" : " tag-open"}">${paid ? "Quota pagata" : escapeHtml(row.Stato || "Da pagare")}</span>
            <span class="tag${gifts ? "" : " tag-open"}">${gifts ? patches(gifts) : "Patch da dare"}</span>
          </div>
          <div class="item-meta">${escapeHtml(joined([`${euro.format(toAmount(row["Quota pagata"]))} versati${row["Data pagamento"] ? ` il ${row["Data pagamento"]}` : ""}`, row.Metodo, row.Note]))}</div>
        </div>`;
    }).join("")
    : `<p class="empty">Nessun socio trovato.</p>`;
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}


/* ---------- Grafici andamento ---------- */

function parseItDate(value) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(value ?? "").trim());
  if (!match) return null;
  return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
}

function toAmount(value) {
  if (typeof value === "number") return value;
  const parsed = Number(String(value ?? "").replace(/[€\s]/g, "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

const isYesValue = (value) => ["si", "sì", "yes", "true"].includes(String(value ?? "").trim().toLowerCase());
const MONTHS_IT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const shortDate = (date) => `${date.getDate()} ${MONTHS_IT[date.getMonth()]}`;

function collectedSales(excel) {
  return excel.sales.rows
    .filter((row) => isYesValue(row["Incassato?"]))
    .map((row) => ({ date: parseItDate(row.Data), amount: toAmount(row.Ricavo) }))
    .filter((item) => item.date && item.amount);
}

function cashEvents(excel) {
  const events = [];
  excel.people.rows.forEach((row) => {
    const date = parseItDate(row["Data pagamento"]);
    const amount = toAmount(row["Quota pagata"]) + toAmount(row["Anticipo da rimborsare"]);
    if (date && amount) events.push({ date, amount });
  });
  collectedSales(excel).forEach((item) => events.push(item));
  excel.purchases.rows.forEach((row) => {
    const state = String(row["Stato pagamento"] ?? "").toLowerCase();
    const date = parseItDate(row.Data);
    if (date && (state === "pagato" || state === "parziale")) events.push({ date, amount: -toAmount(row["Costo totale"]) });
  });
  excel.expenses.rows.forEach((row) => {
    const date = parseItDate(row.Data);
    if (date && isYesValue(row["Approvata?"])) events.push({ date, amount: -toAmount(row.Importo) });
  });
  return events.sort((a, b) => a.date - b.date);
}

function cumulativeByDay(events) {
  const points = [];
  let total = 0;
  events.forEach((event) => {
    total += event.amount;
    const last = points[points.length - 1];
    if (last && last.date.getTime() === event.date.getTime()) last.value = total;
    else points.push({ date: event.date, value: total });
  });
  return points;
}

const chartWidth = (target) => Math.max(target.clientWidth, 280);

function svgFrame(width, height, inner) {
  return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img">${inner}</svg>`;
}

function renderMonthlyChart(excel) {
  const target = document.querySelector("#chartMonthly");
  if (!target) return;
  const sales = collectedSales(excel);
  if (!sales.length) { target.innerHTML = "<p class=\"empty\">Nessuna vendita incassata.</p>"; return; }
  const first = new Date(Math.min(...sales.map((s) => s.date)));
  const last = new Date(Math.max(...sales.map((s) => s.date)));
  const months = [];
  for (let d = new Date(first.getFullYear(), first.getMonth(), 1); d <= last; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    months.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: MONTHS_IT[d.getMonth()], value: 0 });
  }
  sales.forEach((s) => {
    const month = months.find((m) => m.key === `${s.date.getFullYear()}-${s.date.getMonth()}`);
    if (month) month.value += s.amount;
  });
  const W = chartWidth(target), H = 260, top = 34, bottom = 34, left = 0, right = 0;
  const max = Math.max(...months.map((m) => m.value), 1);
  const slot = (W - left - right) / months.length;
  const barW = Math.min(72, slot * 0.7);
  const best = Math.max(...months.map((m) => m.value));
  const bars = months.map((m, i) => {
    const h = (m.value / max) * (H - top - bottom);
    const x = left + slot * i + (slot - barW) / 2;
    const y = H - bottom - h;
    const cls = m.value === best ? "bar-m bar-top" : "bar-m";
    return `<rect class="${cls}" x="${x}" y="${y}" width="${barW}" height="${Math.max(h, 0)}" rx="4"><title>${m.label}: ${euro.format(m.value)}</title></rect>
      <text class="chart-value" x="${x + barW / 2}" y="${y - 8}" text-anchor="middle">${integer.format(m.value)} €</text>
      <text x="${x + barW / 2}" y="${H - 14}" text-anchor="middle">${m.label}</text>`;
  }).join("");
  target.innerHTML = svgFrame(W, H, `<line class="chart-base" x1="0" x2="${W}" y1="${H - bottom}" y2="${H - bottom}"/>${bars}`);
  target.querySelector("svg").setAttribute("aria-label", "Ricavi incassati per mese: " + months.map((m) => `${m.label} ${integer.format(m.value)} euro`).join(", "));
}

function lineChart(points, opts) {
  const W = opts.width, H = 260, top = 30, bottom = 34, left = 6, right = 66;
  const minT = points[0].date.getTime(), maxT = points[points.length - 1].date.getTime();
  const values = points.map((p) => p.value).concat(opts.extraValues || []);
  const minV = Math.min(0, ...values), maxV = Math.max(...values, 1);
  const x = (t) => left + ((t - minT) / Math.max(maxT - minT, 1)) * (W - left - right);
  const y = (v) => top + (1 - (v - minV) / (maxV - minV)) * (H - top - bottom);
  let path = "";
  points.forEach((p, i) => {
    const px = x(p.date.getTime()), py = y(p.value);
    if (i === 0) path += `M${px},${py}`;
    else path += `H${px}V${py}`;
  });
  const lastP = points[points.length - 1];
  const zero = minV < 0 ? `<line class="chart-zero" x1="${left}" x2="${W - right}" y1="${y(0)}" y2="${y(0)}"/>` : "";
  const ticks = [points[0], lastP].map((p, i) => `<text x="${x(p.date.getTime())}" y="${H - 14}" text-anchor="${i ? "end" : "start"}">${shortDate(p.date)}</text>`).join("");
  return { W, H, x, y, path, lastP, zero, ticks, left, right };
}

function renderCashChart(excel) {
  const target = document.querySelector("#chartCash");
  if (!target) return;
  const points = cumulativeByDay(cashEvents(excel));
  if (points.length < 2) { target.innerHTML = "<p class=\"empty\">Dati insufficienti.</p>"; return; }
  const c = lineChart(points, { width: chartWidth(target) });
  const lowest = points.reduce((a, b) => (b.value < a.value ? b : a));
  const inner = `${c.zero}<path class="line line-cash" d="${c.path}"/>
    <circle class="dot" cx="${c.x(c.lastP.date.getTime())}" cy="${c.y(c.lastP.value)}" r="5"/>
    <text class="chart-value" x="${c.x(c.lastP.date.getTime()) + 8}" y="${c.y(c.lastP.value) + 5}">${integer.format(c.lastP.value)} €</text>
    ${c.ticks}`;
  target.innerHTML = svgFrame(c.W, c.H, inner);
  const caption = document.querySelector("#cashText");
  if (caption) {
    caption.textContent = lowest.value < 0
      ? `Punto più basso ${euro.format(lowest.value)} il ${lowest.date.toLocaleDateString("it-IT")}, quando lotto e stampo erano pagati ma non tutte le quote. Oggi ${euro.format(c.lastP.value)}.`
      : `Oggi ${euro.format(c.lastP.value)}.`;
  }
  target.querySelector("svg").setAttribute("aria-label", `Cassa nel tempo: da ${integer.format(points[0].value)} euro il ${shortDate(points[0].date)} a ${integer.format(c.lastP.value)} euro il ${shortDate(c.lastP.date)}`);
}

// Il segno sta sulla linea dei costi; la scritta va dalla parte dove la curva non passa.
function breakEvenMark(x, y, label) {
  const left = x > 240;
  return `<circle class="dot dot-red" cx="${x}" cy="${y}" r="7"/>
    <text class="chart-value" x="${left ? x - 14 : x + 14}" y="${left ? y - 10 : y + 22}" text-anchor="${left ? "end" : "start"}">${label}</text>`;
}

function renderBreakEvenChart(excel) {
  const target = document.querySelector("#chartBreakEven");
  const text = document.querySelector("#breakEvenText");
  if (!target) return;
  const sales = collectedSales(excel).sort((a, b) => a.date - b.date);
  const costs = (excel.summary.patchPurchaseCost || 0) + (excel.summary.categoryExpenses || 0);
  const points = cumulativeByDay(sales);
  if (points.length < 2) { target.innerHTML = "<p class=\"empty\">Dati insufficienti.</p>"; return; }
  const c = lineChart(points, { width: chartWidth(target), extraValues: [costs] });
  const crossing = points.find((p) => p.value >= costs);
  const cy = c.y(costs);
  const inner = `<line class="line-costs" x1="${c.left}" x2="${c.W - c.right}" y1="${cy}" y2="${cy}"/>
    <text x="${c.left + 4}" y="${cy - 8}">Costi: ${integer.format(costs)} €</text>
    <path class="line line-revenue" d="${c.path}"/>
    ${crossing ? breakEvenMark(c.x(crossing.date.getTime()), cy, `Pareggio: ${shortDate(crossing.date)}`) : ""}
    <circle class="dot" cx="${c.x(c.lastP.date.getTime())}" cy="${c.y(c.lastP.value)}" r="5"/>
    <text class="chart-value" x="${c.x(c.lastP.date.getTime()) + 8}" y="${c.y(c.lastP.value) + 5}">${integer.format(c.lastP.value)} €</text>
    ${c.ticks}`;
  target.innerHTML = svgFrame(c.W, c.H, inner);
  target.querySelector("svg").setAttribute("aria-label", crossing ? `Ricavi cumulati contro costi: pareggio raggiunto il ${shortDate(crossing.date)}` : "Ricavi cumulati contro costi: pareggio non ancora raggiunto");
  if (text) {
    text.textContent = crossing
      ? `Le vendite hanno coperto tutti i costi (${euro.format(costs)}) il ${crossing.date.toLocaleDateString("it-IT")}. Da lì sono entrati altri ${euro.format(c.lastP.value - costs)}.`
      : `Mancano ${euro.format(costs - c.lastP.value)} di vendite per coprire i costi.`;
  }
}

function renderCharts(excel) {
  try {
    renderMonthlyChart(excel);
    renderCashChart(excel);
    renderBreakEvenChart(excel);
  } catch (error) {
    console.warn("Grafici non disponibili", error);
  }
}
