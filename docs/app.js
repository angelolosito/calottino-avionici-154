const DATA_URL = `statuto.json?v=${Date.now()}`;
const CACHE_KEY = "calottino-site-data";

let siteData;
let memberRows = [];

const euro = new Intl.NumberFormat("it-IT", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 2,
});

const integer = new Intl.NumberFormat("it-IT", {
  maximumFractionDigits: 0,
});

document.addEventListener("DOMContentLoaded", init);

async function init() {
  document.querySelector("#reloadDataButton")?.addEventListener("click", () => window.location.reload());

  try {
    let baseData = null;
    try {
      const response = await fetch(DATA_URL, { cache: "no-store" });
      if (response.ok) baseData = await response.json();
    } catch {
      // statuto.json contiene solo lo statuto e i titoli della pagina.
    }
    siteData = await window.loadSheetData(baseData);
    saveCachedData(siteData);
    memberRows = siteData.excel.people.rows;
    hideDataBanner();
    renderAll();
    bindEvents();
  } catch (error) {
    loadCachedData(error);
  }
}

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
    bindEvents();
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

function bindEvents() {
  const search = document.querySelector("#memberSearch");
  search.addEventListener("input", () => {
    const query = search.value.trim().toLowerCase();
    const filtered = memberRows.filter((row) => {
      return Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(query));
    });
    renderPeople(filtered);
  });

  document.querySelector('.main-nav a[href="#quote"]')?.addEventListener("click", () => {
    document.querySelector("#membersDetails").open = true;
  });
}

function renderAll() {
  const excel = siteData.excel;
  const summary = excel.summary;

  document.querySelector("#updatedAt").textContent = formatDateTime(siteData.sources.excel.modifiedAt);
  document.querySelector("#workbookSubtitle").textContent = excel.workbookSubtitle;
  document.querySelector("#cashHero").textContent = euro.format(summary.cashAvailable);
  document.querySelector("#sourceInfo").textContent = `Fonte: ${siteData.sources.excel.file}`;

  renderKpis(summary);
  renderManagementResult(summary);
  renderFlowList(excel.flows.rows);
  renderInventoryList(excel.inventory.rows);
  renderPatchDashboard(summary);
  renderPeople(memberRows);
  renderDataTable("#assignmentsTable", excel.assignments?.rows || [], ["Data affidamento", "Venditore", "Quantità affidata", "Quantità venduta", "Quantità restituita", "Patch ancora affidate", "Incasso vendite", "Versato in cassa", "Denaro da versare", "Stato", "Stato / Note"], "Nessuna patch affidata a venditori.");
  renderDataTable("#salesTable", excel.sales.rows, ["Data", "Acquirente", "Venditore", "Tipo", "Quantità", "Prezzo unitario", "Ricavo", "Utile lordo", "Incassato?", "Metodo", "Note"], "Nessuna vendita registrata.");
  renderDataTable("#purchasesTable", excel.purchases.rows, ["Data", "Fornitore", "Lotto / Descrizione", "Quantità", "Costo unitario", "Costo totale", "Stato pagamento"], "Nessun acquisto registrato.");
  renderDataTable("#expensesTable", excel.expenses.rows, ["Data", "Categoria", "Descrizione", "Importo", "Pagato da", "Metodo", "Approvata?", "Note"], "Nessuna spesa registrata.");
  const visibleParameters = excel.parameters.rows.filter((row) => !String(row.Voce || "").includes("Margine unitario"));
  renderDataTable("#parametersTable", visibleParameters, ["Voce", "Valore", "Unità", "Note"], "Nessun parametro disponibile.");
  renderStatute(siteData.statute);
  renderCharts(excel);
}

function renderKpis(summary) {
  const cards = [
    ["Ricavi patch", euro.format(summary.patchRevenue), `${euro.format(summary.patchRevenueExternal || 0)} esterni, ${euro.format(summary.patchRevenueInternal || 0)} interni`],
    ["Patch disponibili", integer.format(summary.patchAvailable), `${integer.format(summary.patchInStock ?? summary.patchAvailable)} in magazzino, ${integer.format(summary.patchEntrusted || 0)} affidate`],
  ];

  document.querySelector("#kpiGrid").innerHTML = cards
    .map(([label, value, note]) => `
      <article class="kpi-card">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(value)}</strong>
        <small>${escapeHtml(note)}</small>
      </article>
    `)
    .join("");
}

function renderManagementResult(summary) {
  const income = Number(summary.duesCollected || 0) + Number(summary.patchRevenueInCash ?? summary.patchRevenue ?? 0);
  const expenses = Number(summary.patchPurchaseCost || 0) + Number(summary.categoryExpenses || 0);
  const result = income - expenses;
  document.querySelector("#managementIncome").textContent = euro.format(income);
  document.querySelector("#managementExpenses").textContent = euro.format(expenses);
  document.querySelector("#managementResult").textContent = euro.format(result);
  document.querySelector("#managementResult").classList.toggle("is-negative", result < 0);
}

function renderFlowList(rows) {
  document.querySelector("#flowList").innerHTML = rows
    .map((row) => `
      <div class="flow-item">
        <span>${escapeHtml(row.Voce)}</span>
        <strong>${formatByUnit(row.Importo, row.Segno)}</strong>
      </div>
    `)
    .join("");
}

function renderInventoryList(rows) {
  const visibleRows = rows.filter((row) => ["Patch acquistate", "Patch vendute", "Patch disponibili"].includes(row.Voce));
  visibleRows.push({ Voce: "Patch affidate", Valore: siteData.excel.summary.patchEntrusted || 0, Unità: "pezzi" });
  document.querySelector("#inventoryList").innerHTML = visibleRows
    .map((row) => `
      <div class="mini-item">
        <span>${escapeHtml(row.Voce)}</span>
        <strong>${formatInventory(row.Valore, row.Unità)}</strong>
      </div>
    `)
    .join("");
}

function renderPatchDashboard(summary) {
  const summaryTarget = document.querySelector("#patch-summary");
  const quickStatsTarget = document.querySelector("#patchQuickStats");
  if (!summaryTarget || !quickStatsTarget) return;

  const cards = [
    [
      "Magazzino centrale",
      integer.format(summary.patchInStock ?? summary.patchAvailable ?? 0),
      `${integer.format(summary.patchEntrusted || 0)} affidate, ${integer.format(summary.patchSold || 0)} vendute`,
    ],
    [
      "Presso i venditori",
      integer.format(summary.patchEntrusted || 0),
      `${euro.format(summary.cashHeldBySellers || 0)} ancora da versare`,
    ],
    [
      "Vendite registrate",
      integer.format(summary.salesCount || 0),
      `${euro.format(summary.patchRevenue || 0)} incassati`,
    ],
    [
      "Ricavi divisi",
      euro.format(summary.patchRevenue || 0),
      `${euro.format(summary.patchRevenueExternal || 0)} esterni, ${euro.format(summary.patchRevenueInternal || 0)} interni`,
    ],
  ];

  summaryTarget.innerHTML = cards
    .map(([label, value, note]) => `
      <article class="patch-summary-card">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(value)}</strong>
        <small>${escapeHtml(note)}</small>
      </article>
    `)
    .join("");

  const quickStats = [
    ["Vendite", integer.format(summary.salesCount || 0)],
    ["In magazzino", integer.format(summary.patchInStock ?? summary.patchAvailable ?? 0)],
    ["Da versare", euro.format(summary.cashHeldBySellers || 0)],
  ];

  quickStatsTarget.innerHTML = quickStats
    .map(([label, value]) => `
      <div class="patch-quick-stat">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(value)}</strong>
      </div>
    `)
    .join("");
}

function renderPeople(rows) {
  renderDataTable(
    "#peopleTable",
    rows,
    ["ID", "Nome / Cognome", "Quota dovuta", "Quota pagata", "Anticipo da rimborsare", "Saldo", "Stato", "Data pagamento", "Metodo", "Note"],
    "Nessun componente trovato.",
  );
}

function renderDataTable(target, rows, columns, emptyText) {
  const element = document.querySelector(target);
  if (!rows.length) {
    element.innerHTML = `<div class="empty-state">${escapeHtml(emptyText)}</div>`;
    return;
  }

  element.innerHTML = `
    <table>
      <thead>
        <tr>${columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}</tr>
      </thead>
      <tbody>
        ${rows.map((row) => `
          <tr>
            ${columns.map((column) => `<td>${formatCell(row[column], column, row)}</td>`).join("")}
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function renderStatute(statute) {
  const sections = statute?.sections || [];
  document.querySelector("#statuteNotice").textContent = statute?.notice || "";

  if (!sections.length) {
    document.querySelector("#statuteIndex").innerHTML = "";
    document.querySelector("#statuteContent").innerHTML =
      `<div class="empty-state">Statuto non disponibile.</div>`;
    return;
  }

  document.querySelector("#statuteIndex").innerHTML = sections
    .map((section, index) => `<a href="#statute-${index}">${escapeHtml(section.title)}</a>`)
    .join("");

  document.querySelector("#statuteContent").innerHTML = sections
    .map((section, index) => `
      <details class="statute-card" id="statute-${index}" ${index < 3 ? "open" : ""}>
        <summary>${escapeHtml(section.title)}</summary>
        <div class="statute-body">
          ${section.blocks.map(renderStatuteBlock).join("")}
        </div>
      </details>
    `)
    .join("");
}

function renderStatuteBlock(block) {
  if (block.type === "paragraph") {
    return `<p>${escapeHtml(block.text)}</p>`;
  }

  if (block.rows.length === 1 && block.rows[0].length === 1) {
    return `<p>${escapeHtml(block.rows[0][0])}</p>`;
  }

  const [head, ...body] = block.rows;
  return `
    <div class="statute-table">
      <table>
        <thead><tr>${head.map((cell) => `<th>${escapeHtml(cell)}</th>`).join("")}</tr></thead>
        <tbody>
          ${body.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function formatCell(value, column, row = {}) {
  if (value === null || value === undefined || value === "") return "";
  if (column === "Valore") {
    return row.Unità === "€" ? euro.format(Number(value) || 0) : escapeHtml(String(value));
  }
  if (["Quota dovuta", "Quota pagata", "Anticipo da rimborsare", "Saldo", "Prezzo unitario", "Ricavo", "Costo unitario", "Costo totale", "Importo", "Utile lordo", "Incasso vendite", "Versato in cassa", "Denaro da versare"].includes(column)) {
    return euro.format(Number(value) || 0);
  }
  if (column === "Stato" || column === "Stato pagamento" || column === "Stato consegna" || column === "Approvata?" || column === "Incassato?") {
    return `<span class="status ${statusClass(value)}">${escapeHtml(String(value))}</span>`;
  }
  return escapeHtml(String(value));
}

function statusClass(value) {
  const normalized = String(value).toLowerCase();
  if (normalized.includes("pagata") || normalized.includes("pagato") || normalized.includes("chiuso") || normalized === "sì") return "status-paid";
  if (normalized.includes("parziale") || normalized.includes("affidamento")) return "status-partial";
  return "status-open";
}

function formatByUnit(value, sign) {
  const numeric = Number(value) || 0;
  if (sign === "Entrata") return `+${euro.format(numeric)}`;
  if (sign === "Uscita") return `-${euro.format(numeric)}`;
  return euro.format(numeric);
}

function formatInventory(value, unit) {
  const numeric = Number(value) || 0;
  if (unit === "€") return euro.format(numeric);
  return `${integer.format(numeric)} ${escapeHtml(unit || "")}`.trim();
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

function svgFrame(width, height, inner) {
  return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img">${inner}</svg>`;
}

function renderMonthlyChart(excel) {
  const target = document.querySelector("#chartMonthly");
  if (!target) return;
  const sales = collectedSales(excel);
  if (!sales.length) { target.innerHTML = "<p class=\"chart-empty\">Nessuna vendita incassata.</p>"; return; }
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
  const W = 560, H = 280, top = 34, bottom = 40, left = 8, right = 8;
  const max = Math.max(...months.map((m) => m.value), 1);
  const slot = (W - left - right) / months.length;
  const barW = Math.min(56, slot * 0.62);
  const best = Math.max(...months.map((m) => m.value));
  const bars = months.map((m, i) => {
    const h = (m.value / max) * (H - top - bottom);
    const x = left + slot * i + (slot - barW) / 2;
    const y = H - bottom - h;
    const cls = m.value === best ? "bar bar-top" : "bar";
    return `<rect class="${cls}" x="${x}" y="${y}" width="${barW}" height="${Math.max(h, 0)}" rx="4"><title>${m.label}: ${euro.format(m.value)}</title></rect>
      <text class="chart-value" x="${x + barW / 2}" y="${y - 8}" text-anchor="middle">${integer.format(m.value)} €</text>
      <text class="chart-axis" x="${x + barW / 2}" y="${H - 14}" text-anchor="middle">${m.label}</text>`;
  }).join("");
  target.innerHTML = svgFrame(W, H, `<line class="chart-base" x1="0" x2="${W}" y1="${H - bottom}" y2="${H - bottom}"/>${bars}`);
  target.querySelector("svg").setAttribute("aria-label", "Ricavi incassati per mese: " + months.map((m) => `${m.label} ${integer.format(m.value)} euro`).join(", "));
}

function lineChart(points, opts) {
  const W = opts.width || 560, H = 280, top = 30, bottom = 40, left = 10, right = 60;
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
  const ticks = [points[0], lastP].map((p, i) => `<text class="chart-axis" x="${x(p.date.getTime())}" y="${H - 14}" text-anchor="${i ? "end" : "start"}">${shortDate(p.date)}</text>`).join("");
  return { W, H, x, y, path, lastP, zero, ticks, left, right };
}

function renderCashChart(excel) {
  const target = document.querySelector("#chartCash");
  if (!target) return;
  const points = cumulativeByDay(cashEvents(excel));
  if (points.length < 2) { target.innerHTML = "<p class=\"chart-empty\">Dati insufficienti.</p>"; return; }
  const c = lineChart(points, {});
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

function renderBreakEvenChart(excel) {
  const target = document.querySelector("#chartBreakEven");
  const text = document.querySelector("#breakEvenText");
  if (!target) return;
  const sales = collectedSales(excel).sort((a, b) => a.date - b.date);
  const costs = (excel.summary.patchPurchaseCost || 0) + (excel.summary.categoryExpenses || 0);
  const points = cumulativeByDay(sales);
  if (points.length < 2) { target.innerHTML = "<p class=\"chart-empty\">Dati insufficienti.</p>"; return; }
  const c = lineChart(points, { width: 1120, extraValues: [costs] });
  const crossing = points.find((p) => p.value >= costs);
  const cy = c.y(costs);
  const inner = `<line class="line-costs" x1="${c.left}" x2="${c.W - c.right}" y1="${cy}" y2="${cy}"/>
    <text class="chart-note" x="${c.left + 4}" y="${cy - 8}">Costi totali ${integer.format(costs)} € (lotto e spese)</text>
    <path class="line line-revenue" d="${c.path}"/>
    ${crossing ? `<circle class="dot dot-red" cx="${c.x(crossing.date.getTime())}" cy="${c.y(crossing.value)}" r="7"/>
    <text class="chart-value" x="${c.x(crossing.date.getTime())}" y="${c.y(crossing.value) - 14}" text-anchor="middle">Pareggio: ${shortDate(crossing.date)}</text>` : ""}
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
