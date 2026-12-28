/*
 * Legge i dati direttamente dal Foglio Google "Calottino Avionici – Gestione"
 * e ricostruisce la stessa struttura che prima generava scripts/excel_to_json.py.
 * Il foglio deve essere condiviso "chiunque abbia il link: lettore".
 */
(function () {
  const SHEET_ID = "1-ch7xASWBDw6jYwldzQ-wLCqknyzoGAPvJZdrqe9oIQ";
  const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`;
  const GIDS = {
    Parametri: 1227776027,
    Persone_Quote: 472546520,
    Acquisti_Patch: 2060428565,
    Vendite_Patch: 1092228544,
    Spese_Categoria: 1168432824,
    Affidamenti_Patch: 653737756,
  };

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i += 1;
          } else {
            quoted = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i += 1;
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
    if (field !== "" || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  // "€ 1.234,50" -> 1234.5 ; "-€ 5,40" -> -5.4 ; "12" -> 12 ; testo -> null
  function toNumber(raw) {
    if (typeof raw === "number") return raw;
    if (typeof raw !== "string") return null;
    let s = raw.replace(/ /g, " ").trim();
    if (!s || /[a-zA-Z\/]/.test(s)) return null;
    let negative = false;
    if (s.startsWith("-") || (s.startsWith("(") && s.endsWith(")"))) {
      negative = true;
      s = s.replace(/^[-(]|\)$/g, "");
    }
    s = s.replace(/€/g, "").replace(/\s/g, "");
    if (!/^[\d.,]+$/.test(s)) return null;
    if (s.includes(",")) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, "");
    }
    const value = Number(s);
    if (!Number.isFinite(value)) return null;
    return negative ? -value : value;
  }

  function cleanValue(raw) {
    if (raw === undefined || raw === null) return null;
    const text = String(raw).replace(/ /g, " ").trim();
    if (!text) return null;
    const asNumber = toNumber(text);
    return asNumber === null ? text : asNumber;
  }

  const present = (value) => value !== null && value !== undefined && value !== "";
  const number = (value, fallback = 0) => {
    if (typeof value === "number") return value;
    const parsed = toNumber(value);
    return parsed === null ? fallback : parsed;
  };
  const isYes = (value) =>
    ["si", "sì", "yes", "true", "pagata", "pagato", "approvata", "approvato"].includes(
      String(value ?? "").trim().toLowerCase(),
    );

  async function fetchSheet(name) {
    const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${GIDS[name]}&t=${Date.now()}`;
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`Foglio ${name}: HTTP ${response.status}`);
    const text = await response.text();
    if (text.trimStart().startsWith("<")) throw new Error(`Foglio ${name} non condiviso pubblicamente`);
    return parseCsv(text);
  }

  function tableFromSheet(grid, sheetName, headerRow, requiredHeaders) {
    const headerCells = grid[headerRow - 1] || [];
    const headers = headerCells.map(cleanValue).filter(present).map(String);
    const rows = [];
    for (let r = headerRow; r < grid.length; r += 1) {
      const line = grid[r] || [];
      const row = {};
      headers.forEach((header, index) => {
        row[header] = cleanValue(line[index]);
      });
      const keys = requiredHeaders || headers;
      row._riga = r + 1;
      if (keys.some((key) => present(row[key]))) rows.push(row);
    }
    return {
      title: cleanValue((grid[0] || [])[0]) || sheetName,
      sheet: sheetName,
      headers,
      rows,
    };
  }

  function parameterValue(rows, label) {
    const row = rows.find((item) => item.Voce === label);
    return row ? number(row.Valore) : 0;
  }

  function isAdvanceReimbursement(row) {
    const text = ["Categoria", "Descrizione", "Note"]
      .map((key) => String(row[key] ?? ""))
      .join(" ")
      .toLowerCase();
    return text.includes("rimborso") && text.includes("anticipo");
  }

  function buildFlows(s) {
    const rows = [
      { Voce: "Quote incassate", Importo: s.duesCollected, Segno: "Entrata", Note: "Quote iniziali effettive pagate dai componenti" },
    ];
    if (s.advancesReceived) {
      rows.push({ Voce: "Anticipi da restituire", Importo: s.advancesOutstanding, Segno: "Debito", Note: "Anticipi temporanei registrati nelle quote, esclusi dagli incassi quota" });
    }
    rows.push(
      { Voce: "Ricavi patch incassati totali", Importo: s.patchRevenue, Segno: "Entrata", Note: "Vendite incassate totali: esterni + interni" },
      { Voce: "Costo acquisti patch", Importo: s.patchPurchaseCost, Segno: "Uscita", Note: "Acquisti patch registrati come pagati/parziali" },
      { Voce: "Spese categoria", Importo: s.categoryExpenses, Segno: "Uscita", Note: "Spese approvate, inclusi eventuali rimborsi anticipo già pagati" },
      { Voce: "Cassa disponibile stimata", Importo: s.cashAvailable, Segno: "Saldo", Note: "Entrate, ricavi e anticipi temporanei - uscite" },
    );
    if (s.advancesOutstanding) {
      rows.push({ Voce: "Saldo netto dopo rimborsi", Importo: s.netAfterAdvances, Segno: "Saldo", Note: "Cassa stimata al netto degli anticipi ancora da restituire" });
    }
    rows.push(
      { Voce: "Ricavi patch esterni incassati", Importo: s.patchRevenueExternal, Segno: "Entrata", Note: "Vendite incassate a prezzo esterni o scontate" },
      { Voce: "Ricavi patch interni incassati", Importo: s.patchRevenueInternal, Segno: "Entrata", Note: "Vendite incassate a prezzo interni" },
    );
    return { title: "Flussi principali", headers: ["Voce", "Importo", "Segno", "Note"], rows };
  }

  function buildInventory(s) {
    return {
      title: "Magazzino patch",
      headers: ["Voce", "Valore", "Unità", "Note"],
      rows: [
        { Voce: "Patch acquistate", Valore: s.patchPurchased, "Unità": "pezzi", Note: "Totale inserito in Acquisti_Patch" },
        { Voce: "Patch vendute", Valore: s.patchSold, "Unità": "pezzi", Note: "Vendite, esclusi gli omaggi" },
        { Voce: "Patch omaggio", Valore: s.patchGifted, "Unità": "pezzi", Note: "Omaggi di iscrizione e altri omaggi" },
        { Voce: "Patch disponibili", Valore: s.patchAvailable, "Unità": "pezzi", Note: "Acquistate - vendute - omaggi" },
        { Voce: "Break-even acquisti a prezzo esterni", Valore: s.breakEvenPatchesExternal, "Unità": "pezzi", Note: "Patch da vendere a prezzo esterni per coprire il costo acquisti" },
        { Voce: "Margine unitario esterni", Valore: s.patchUnitMarginExternal, "Unità": "€", Note: "Prezzo esterni - costo unitario" },
        { Voce: "Break-even acquisti a prezzo interni", Valore: s.breakEvenPatchesInternal, "Unità": "pezzi", Note: "Patch da vendere a prezzo interni per coprire il costo acquisti" },
        { Voce: "Margine unitario interni", Valore: s.patchUnitMarginInternal, "Unità": "€", Note: "Prezzo interni - costo unitario" },
      ],
    };
  }

  function buildExcel(grids, base) {
    const people = tableFromSheet(grids.Persone_Quote, "Persone_Quote", 3, ["ID", "Nome / Cognome"]);
    const purchases = tableFromSheet(grids.Acquisti_Patch, "Acquisti_Patch", 3, ["Data", "Fornitore", "Lotto / Descrizione", "Quantità", "Costo totale", "Pagato da"]);
    const sales = tableFromSheet(grids.Vendite_Patch, "Vendite_Patch", 3, ["Data", "Acquirente", "Quantità", "Ricavo"]);
    const assignments = tableFromSheet(grids.Affidamenti_Patch, "Affidamenti_Patch", 3, ["Data affidamento", "Venditore", "Quantità affidata"]);
    const expenses = tableFromSheet(grids.Spese_Categoria, "Spese_Categoria", 3, ["Data", "Categoria", "Descrizione", "Importo", "Pagato da"]);
    const parameters = tableFromSheet(grids.Parametri, "Parametri", 3, ["Voce"]);

    const memberRows = people.rows;
    const nameKey = (value) => String(value ?? "").normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toLowerCase();
    memberRows.forEach((member) => {
      member["Patch omaggio"] = sales.rows
        .filter((row) => row.Tipo === "Omaggio iscrizione" && nameKey(row.Acquirente) === nameKey(member["Nome / Cognome"]))
        .reduce((total, row) => total + number(row["Quantità"]), 0);
    });
    const purchaseRows = purchases.rows;
    const saleRows = sales.rows;
    const expenseRows = expenses.rows;
    const parameterRows = parameters.rows;
    const sum = (list, fn) => list.reduce((total, item) => total + fn(item), 0);

    const paidMembers = memberRows.filter((row) => row.Stato === "Pagata").length;
    const partialMembers = memberRows.filter((row) => row.Stato === "Parziale").length;
    const dueTotal = sum(memberRows, (row) => number(row["Quota dovuta"]));
    const paidTotal = sum(memberRows, (row) => number(row["Quota pagata"]));
    const advancesReceived = sum(memberRows, (row) => number(row["Anticipo da rimborsare"]));

    const externalPrice = parameterValue(parameterRows, "Prezzo rivendita patch Esterni");
    const internalPrice = parameterValue(parameterRows, "Prezzo rivendita patch Interni");
    const externalMargin = parameterValue(parameterRows, "Margine unitario patch Esterni");
    const internalMargin = parameterValue(parameterRows, "Margine unitario patch Interni");

    const patchPurchased = sum(purchaseRows, (row) => number(row["Quantità"]));
    const patchSold = sum(saleRows.filter((row) => !String(row.Tipo ?? "").startsWith("Omaggio")), (row) => number(row["Quantità"]));
    const isGift = (row) => String(row.Tipo ?? "").startsWith("Omaggio");
    const patchGifted = sum(saleRows.filter(isGift), (row) => number(row["Quantità"]));
    const patchAvailable = patchPurchased - patchSold - patchGifted;
    const patchPurchaseCost = sum(
      purchaseRows.filter((row) => isYes(row["Stato pagamento"]) || String(row["Stato pagamento"] ?? "").toLowerCase() === "parziale"),
      (row) => number(row["Costo totale"]),
    );
    const approved = expenseRows.filter((row) => isYes(row["Approvata?"]));
    const approvedExpenses = sum(approved, (row) => number(row.Importo));
    const advancesReimbursed = sum(approved.filter(isAdvanceReimbursement), (row) => number(row.Importo));
    const advancesOutstanding = Math.max(advancesReceived - advancesReimbursed, 0);
    const collected = saleRows.filter((row) => isYes(row["Incassato?"]));
    const patchRevenue = sum(collected, (row) => number(row.Ricavo));
    const patchGrossProfit = sum(collected, (row) => number(row["Utile lordo"]));
    // Interni = vendite a prezzo interni; esterni = tutto il resto (15 € e prezzi scontati).
    const patchRevenueInternal = sum(collected.filter((row) => number(row["Prezzo unitario"]) === internalPrice), (row) => number(row.Ricavo));
    const patchRevenueExternal = patchRevenue - patchRevenueInternal;

    const assignmentViewRows = [];
    let patchEntrusted = 0;
    let cashHeldBySellers = 0;
    assignments.rows.forEach((row) => {
      const seller = String(row.Venditore ?? "").trim();
      if (!seller) return;
      const key = seller.toLowerCase();
      const sellerSales = collected.filter((sale) => String(sale.Venditore ?? "").trim().toLowerCase() === key);
      const soldQuantity = sum(sellerSales, (sale) => number(sale["Quantità"]));
      const salesRevenue = sum(sellerSales, (sale) => number(sale.Ricavo));
      const remainingQuantity = Math.max(number(row["Quantità affidata"]) - soldQuantity - number(row["Quantità restituita"]), 0);
      const cashToDeposit = Math.max(salesRevenue - number(row["Versato in cassa"]), 0);
      patchEntrusted += remainingQuantity;
      cashHeldBySellers += cashToDeposit;
      assignmentViewRows.push({
        ...row,
        "Quantità venduta": soldQuantity,
        "Patch ancora affidate": remainingQuantity,
        "Incasso vendite": salesRevenue,
        "Denaro da versare": cashToDeposit,
        Stato: remainingQuantity === 0 && cashToDeposit === 0 ? "Chiuso" : cashToDeposit > 0 ? "Da versare" : "In affidamento",
      });
    });

    const patchInStock = Math.max(patchAvailable - patchEntrusted, 0);
    const patchRevenueInCash = Math.max(patchRevenue - cashHeldBySellers, 0);
    const cashAvailable = paidTotal + patchRevenueInCash + advancesReceived - patchPurchaseCost - approvedExpenses;
    const breakEvenExternal = externalPrice ? Math.ceil(patchPurchaseCost / externalPrice) : 0;
    const breakEvenInternal = internalPrice ? Math.ceil(patchPurchaseCost / internalPrice) : 0;

    const summary = {
      cashAvailable,
      netAfterAdvances: cashAvailable - advancesOutstanding,
      duesCollected: paidTotal,
      advancesReceived,
      advancesReimbursed,
      advancesOutstanding,
      patchRevenue,
      patchRevenueInCash,
      cashHeldBySellers,
      patchRevenueExternal,
      patchRevenueInternal,
      patchPurchaseCost,
      categoryExpenses: approvedExpenses,
      patchGrossProfit,
      patchPurchased,
      patchSold,
      patchGifted,
      patchUnitCost: parameterValue(parameterRows, "Costo unitario patch"),
      priceExternal: externalPrice,
      priceInternal: internalPrice,
      memberFee: parameterValue(parameterRows, "Quota iniziale"),
      patchAvailable,
      patchInStock,
      patchEntrusted,
      breakEvenPatches: breakEvenExternal,
      breakEvenPatchesExternal: breakEvenExternal,
      breakEvenPatchesInternal: breakEvenInternal,
      patchUnitMargin: externalMargin,
      patchUnitMarginExternal: externalMargin,
      patchUnitMarginInternal: internalMargin,
      membersTotal: memberRows.length,
      membersPaid: paidMembers,
      membersPartial: partialMembers,
      membersOpen: Math.max(memberRows.length - paidMembers - partialMembers, 0),
      duesExpected: dueTotal,
      duesRemaining: Math.max(dueTotal - paidTotal, 0),
      duesCompletionRate: dueTotal ? Math.round((paidTotal / dueTotal) * 1000) / 10 : 0,
      purchasesCount: purchaseRows.length,
      salesCount: saleRows.filter((row) => !isGift(row)).length,
      giftsCount: saleRows.filter(isGift).length,
      assignmentsCount: assignmentViewRows.length,
      expensesCount: expenseRows.length,
    };

    return {
      workbookTitle: base?.workbookTitle || "Dashboard calottino di categoria",
      workbookSubtitle: base?.workbookSubtitle || "",
      summary,
      parameters,
      people,
      purchases,
      sales,
      assignments: {
        title: assignments.title,
        headers: assignments.headers.includes("Stato") ? assignments.headers : [...assignments.headers, "Stato"],
        rows: assignmentViewRows,
      },
      expenses,
      flows: buildFlows(summary),
      inventory: buildInventory(summary),
      worksheets: Object.keys(GIDS),
    };
  }

  // base = statuto.json (statuto e titoli della pagina)
  window.loadSheetData = async function loadSheetData(base) {
    const names = Object.keys(GIDS);
    const grids = {};
    const results = await Promise.all(names.map(fetchSheet));
    names.forEach((name, index) => {
      grids[name] = results[index];
    });
    const now = new Date().toISOString();
    return {
      generatedAt: now,
      sources: {
        excel: { file: "Foglio Google (dati in tempo reale)", modifiedAt: now, url: SHEET_URL },
      },
      excel: buildExcel(grids, base),
      statute: base?.statute || { title: "Statuto del calottino", sections: [], frontBlocks: [], sectionCount: 0 },
    };
  };
})();
