/*
 * Registrazione dei movimenti dal sito.
 * I dati vanno allo script del Foglio Google (script/Codice.gs), che controlla
 * nome e PIN e scrive nel foglio. Qui non c'è nessun segreto.
 */
(function () {
  const API_URL = "https://script.google.com/macros/s/AKfycbzPhLISuOIJGtq4Wm1FW3MvQG2DATqQeHikBp9CppMyAwoaFJ0OBjYq0yeB5PmM0Q1J/exec";
  const KEY = "calottino-accesso";
  const METODI = ["PayPal", "Contanti", "Satispay", "Bonifico", "Revolut Angelo", "Altro"];
  const CATEGORIE = ["Pranzo di categoria", "Regali/Lieti eventi", "Materiale ufficio", "Internet/WiFi", "Patch/acquisti", "Altro"];
  const TIPI = { vendita: "Vendita", omaggio: "Omaggio", riordino: "Riordino", spesa: "Spesa", socio: "Socio" };

  const dialog = document.querySelector("#registra");
  const body = document.querySelector("#recBody");
  const who = document.querySelector("#recWho");
  const money = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", useGrouping: "always" });
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

  let access = readAccess();
  let type = "vendita";
  let ultime = [];
  let pending = null; // ultimo invio senza risposta: si ripete con lo stesso numero, mai due volte
  let busy = false;

  function readAccess() {
    try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
  }
  function saveAccess(value) {
    access = value;
    try { value ? localStorage.setItem(KEY, JSON.stringify(value)) : localStorage.removeItem(KEY); } catch { /* resta valido finché la pagina è aperta */ }
    document.body.classList.toggle("con-accesso", Boolean(value));
  }

  async function call(payload) {
    if (!API_URL) throw new Error("La registrazione non è ancora attiva.");
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 45000);
    try {
      // text/plain: è una richiesta semplice, che Apps Script accetta da un altro sito.
      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ ...payload, gettone: access?.gettone }),
        signal: stop.signal,
      });
      return await response.json();
    } catch {
      throw new Error("Nessuna risposta. Controlla la connessione e premi di nuovo: se era già arrivata, non viene scritta due volte.");
    } finally {
      clearTimeout(timer);
    }
  }

  function newRef() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, "0")).join("");
    return `${b.slice(0, 8)}-${b.slice(8, 12)}-${b.slice(12, 16)}-${b.slice(16, 20)}-${b.slice(20)}`;
  }

  function message(text, tone = "ok") {
    const box = body.querySelector(".rec-msg");
    if (!box) return;
    box.className = `rec-msg is-${tone}`;
    box.textContent = text;
    box.scrollIntoView({ block: "nearest" });
  }

  // ---------- pezzi dei moduli ----------
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const input = (name, label, attrs = "") => `<label class="rec-field"><span>${label}</span><input name="${name}" autocomplete="off" ${attrs}></label>`;
  const amount = (name, label, value = "", attrs = "required") => input(name, label, `inputmode="decimal" placeholder="0,00" value="${value}" ${attrs}`);
  const chips = (name, label, options, chosen) => `<fieldset class="rec-field"><legend>${label}</legend><div class="rec-chips">${options
    .map(([value, text]) => `<label><input type="radio" name="${name}" value="${esc(value)}" ${value === chosen ? "checked" : ""}><span>${esc(text)}</span></label>`).join("")}</div></fieldset>`;
  const methods = (extra = []) => chips("metodo", "Pagamento", [...METODI.map((m) => [m, m]), ...extra], "PayPal");
  const quantity = (value, label = "Quante patch") => `<label class="rec-field"><span>${label}</span><div class="rec-qty">
      <button type="button" data-step="-1" aria-label="Una in meno">−</button>
      <input name="quantita" inputmode="numeric" pattern="[0-9]*" value="${value}" required>
      <button type="button" data-step="1" aria-label="Una in più">+</button></div></label>`;
  const date = () => input("data", "Data", `type="date" value="${today()}" max="${today()}" required`);
  const more = (inner) => `<details class="rec-more"><summary>Data e nota</summary><div>${inner}${input("note", "Nota (facoltativa)", 'maxlength="200"')}</div></details>`;

  function people() {
    const data = window.calottino?.data;
    const names = new Map();
    (data?.people.rows || []).forEach((r) => names.set(String(r["Nome / Cognome"]).toLowerCase(), r["Nome / Cognome"]));
    (data?.sales.rows || []).forEach((r) => { if (r.Acquirente) names.set(String(r.Acquirente).toLowerCase(), names.get(String(r.Acquirente).toLowerCase()) || r.Acquirente); });
    return `<datalist id="recNames">${[...names.values()].sort().map((n) => `<option value="${esc(n)}">`).join("")}</datalist>`;
  }

  function fields(s) {
    const inside = s.priceInternal || 12, outside = s.priceExternal || 15;
    if (type === "vendita") return people() + input("acquirente", "Chi compra", 'list="recNames" required maxlength="80"') + quantity(1)
      + chips("prezzoTipo", "Prezzo a patch", [[String(inside), `Interni ${money.format(inside)}`], [String(outside), `Esterni ${money.format(outside)}`], ["altro", "Altro"]], String(inside))
      + `<div data-if="altro" hidden>${amount("prezzo", "Prezzo a patch in euro", "", "")}</div>`
      + methods([["no", "Paga dopo"]]) + more(date());
    if (type === "omaggio") return people() + input("acquirente", "A chi", 'list="recNames" required maxlength="80"') + quantity(2)
      + chips("iscrizione", "Tipo di omaggio", [["si", "Iscrizione socio"], ["no", "Altro omaggio"]], "si") + more(date());
    if (type === "riordino") return input("fornitore", "Fornitore", 'required maxlength="80" value="Sanarica"')
      + `<div class="rec-row">${quantity(100)}${amount("costo", "Costo a patch in euro", s.patchUnitCost ? s.patchUnitCost.toFixed(2).replace(".", ",") : "")}</div>`
      + chips("pagato", "Pagamento", [["si", "Già pagato"], ["no", "Da pagare"]], "si")
      + `<div class="rec-row">${input("pagatoDa", "Pagato da", 'maxlength="80" placeholder="Cassa"')}${input("descrizione", "Lotto", `maxlength="80" value="Lotto ${(s.purchasesCount || 0) + 1}"`)}</div>` + more(date());
    if (type === "spesa") return chips("verso", "Movimento", [["uscita", "Spesa"], ["entrata", "Soldi raccolti"]], "uscita")
      + input("descrizione", "Per cosa", 'required maxlength="160"')
      + `<div class="rec-row">${amount("importo", "Importo in euro")}<label class="rec-field"><span>Categoria</span><select name="categoria">${CATEGORIE.map((c) => `<option>${c}</option>`).join("")}</select></label></div>`
      + input("pagatoDa", "Chi ha pagato o versato", 'required maxlength="80"') + methods() + more(date());
    return people() + input("nome", "Nome del socio", 'required maxlength="60" list="recNames"')
      + chips("metodo", `Quota di ${money.format(s.memberFee || 25)}`, [...METODI.map((m) => [m, m]), ["no", "Da pagare"]], "PayPal") + more(date());
  }

  // ---------- schermate ----------
  function showLogin(note = "") {
    who.textContent = "Solo per chi gestisce il calottino";
    body.innerHTML = `<p class="rec-msg is-error">${esc(note)}</p>
      <form class="rec-form" data-form="accedi">
        ${input("nome", "Nome", 'required autocapitalize="words" autocomplete="username"')}
        <label class="rec-field"><span>PIN</span><input name="pin" type="password" inputmode="numeric" autocomplete="current-password" required></label>
        <button class="rec-send" type="submit">Entra</button>
        <p class="rec-hint">I dati del sito restano visibili a tutti. Il PIN serve solo per registrare.</p>
      </form>`;
  }

  function showForm(preset = {}) {
    const s = window.calottino?.data?.summary || {};
    who.textContent = access.nome;
    body.innerHTML = `<div class="rec-types" role="group" aria-label="Cosa registrare">${Object.entries(TIPI)
      .map(([key, label]) => `<button type="button" data-tipo="${key}" aria-pressed="${key === type}">${label}</button>`).join("")}</div>
      <p class="rec-msg" role="status"></p>
      <form class="rec-form" data-form="movimento" novalidate>${fields(s)}
        <p class="rec-hint" id="recHint"></p>
        <button class="rec-send" type="submit">Registra</button>
      </form>
      <div class="rec-last" id="recLast"></div>
      <div class="rec-foot"><button type="button" class="rec-link" data-esci>Esci da questo dispositivo</button></div>`;
    Object.entries(preset).forEach(([name, value]) => {
      const el = body.querySelector("form").elements[name];
      if (el) el.value = value;
    });
    showLast();
    refresh();
  }

  function showLast() {
    const box = body.querySelector("#recLast");
    if (!box) return;
    box.innerHTML = ultime.length ? `<h3>Ultime registrazioni</h3>${ultime.map((u) => `
      <div class="rec-last-item ${u.annullato ? "is-void" : ""}">
        <div><span>${esc(u.descrizione)}</span><small>${esc(u.quando)}, ${esc(u.chi)}${u.annullato ? ", annullata" : ""}</small></div>
        ${u.annullabile ? `<button type="button" class="rec-link" data-annulla="${esc(u.ref)}">Annulla</button>` : ""}
      </div>`).join("")}` : "";
  }

  const parse = (v) => {
    const s = String(v ?? "").replace(/[€\s]/g, "");
    const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
    return s && Number.isFinite(n) ? n : NaN;
  };

  // Totale e avvisi aggiornati mentre si compila.
  function refresh() {
    const form = body.querySelector('[data-form="movimento"]');
    if (!form) return;
    const f = Object.fromEntries(new FormData(form));
    const s = window.calottino?.data?.summary || {};
    const other = form.querySelector('[data-if="altro"]');
    if (other) other.hidden = f.prezzoTipo !== "altro";
    const hint = form.querySelector("#recHint"), send = form.querySelector(".rec-send");
    const q = parse(f.quantita), stock = s.patchInStock ?? 0;
    let text = "", warn = false, label = "Registra";
    if (type === "vendita" || type === "omaggio") {
      text = q > stock ? `In magazzino ci sono solo ${stock} patch.` : q > 0 ? `Dopo restano ${stock - q} patch in magazzino.` : "";
      warn = q > stock;
    }
    if (type === "vendita") {
      const total = q * parse(f.prezzoTipo === "altro" ? f.prezzo : f.prezzoTipo);
      if (total > 0) label = `Registra ${money.format(total)}${f.metodo === "no" ? " da incassare" : ""}`;
    } else if (type === "omaggio") {
      label = "Registra omaggio";
    } else if (type === "riordino") {
      const total = q * parse(f.costo);
      if (total > 0) label = `Registra ${money.format(total)}`;
      text = q > 0 ? `Dopo ci saranno ${stock + q} patch in magazzino.` : "";
    } else if (type === "spesa") {
      const v = parse(f.importo);
      if (v > 0) {
        label = `Registra ${money.format(v)}`;
        text = `La cassa passerà da ${money.format(s.cashAvailable || 0)} a ${money.format((s.cashAvailable || 0) + (f.verso === "entrata" ? v : -v))}.`;
      }
    } else {
      const known = (window.calottino?.data?.people.rows || []).find((r) => same(r["Nome / Cognome"], f.nome));
      text = !f.nome ? "" : !known ? "Nuovo socio: verrà aggiunto all'elenco." : known.Stato === "Pagata" ? "Questo socio ha già pagato la quota." : "Già tra i soci: registro solo la quota.";
      warn = known?.Stato === "Pagata";
      label = known ? "Registra quota" : "Aggiungi socio";
    }
    hint.textContent = text;
    hint.classList.toggle("is-warning", warn);
    if (!busy) send.textContent = label;
  }

  function payload(form) {
    const f = Object.fromEntries(new FormData(form));
    const x = { azione: type, data: f.data, note: f.note };
    if (type === "vendita") Object.assign(x, { acquirente: f.acquirente, quantita: parse(f.quantita), prezzo: parse(f.prezzoTipo === "altro" ? f.prezzo : f.prezzoTipo), metodo: f.metodo, incassato: f.metodo !== "no" });
    if (type === "omaggio") Object.assign(x, { acquirente: f.acquirente, quantita: parse(f.quantita), iscrizione: f.iscrizione === "si" });
    if (type === "riordino") Object.assign(x, { fornitore: f.fornitore, quantita: parse(f.quantita), costo: parse(f.costo), pagato: f.pagato === "si", pagatoDa: f.pagatoDa || (f.pagato === "si" ? "Cassa" : ""), descrizione: f.descrizione });
    if (type === "spesa") Object.assign(x, { entrata: f.verso === "entrata", descrizione: f.descrizione, importo: parse(f.importo), categoria: f.categoria, pagatoDa: f.pagatoDa, metodo: f.metodo });
    if (type === "socio") Object.assign(x, { nome: f.nome, metodo: f.metodo, pagata: f.metodo !== "no" });
    return x;
  }

  // Manda una registrazione. Restituisce true se è stata scritta.
  async function send(x) {
    if (busy) return false;
    const content = JSON.stringify(x);
    if (pending?.content !== content) pending = { content, ref: newRef() };
    busy = true;
    const button = body.querySelector(".rec-send");
    if (button) { button.disabled = true; button.textContent = "Registro…"; }
    try {
      const r = await call({ ...x, ref: pending.ref });
      if (r.accesso) { saveAccess(null); showLogin(r.errore); return false; }
      pending = null;
      if (r.errore) { message(r.errore, "error"); return false; }
      ultime = r.ultime || [];
      let late = "";
      try { await window.calottino.reload(); } catch { late = " Ricarica la pagina per vedere i numeri aggiornati."; }
      showForm();
      message(r.messaggio + late);
      return true;
    } catch (error) {
      message(error.message, "error");
      return false;
    } finally {
      busy = false;
      const again = body.querySelector(".rec-send");
      if (again) again.disabled = false;
      refresh();
    }
  }

  async function open(nextType, preset) {
    if (nextType) type = nextType;
    if (!dialog.open) dialog.showModal();
    if (!access) return showLogin();
    showForm(preset);
    try {
      const r = await call({ azione: "ultime" });
      if (r.accesso) { saveAccess(null); return showLogin(r.errore); }
      ultime = r.ultime || [];
      showLast();
    } catch { /* il modulo funziona anche senza l'elenco */ }
  }

  // ---------- eventi ----------
  document.addEventListener("click", (event) => {
    const el = event.target.closest("[data-registra],[data-sospeso]");
    if (!el) return;
    if (!el.dataset.sospeso) return void open(el.dataset.registra);
    const { sospeso, riga, nome } = el.dataset;
    if (sospeso === "omaggio") return void open("omaggio", { acquirente: nome });
    if (sospeso === "socio") return void open("socio", { nome });
    settle(sospeso, Number(riga), nome);
  });

  // Vendita incassata o riordino pagato: si conferma con un tocco.
  function settle(action, row, name) {
    if (!dialog.open) dialog.showModal();
    if (!access) return showLogin();
    who.textContent = access.nome;
    body.innerHTML = `<p class="rec-msg" role="status"></p><form class="rec-form" data-form="chiudi" data-azione="${action}" data-riga="${row}" data-nome="${esc(name)}">
      <p class="rec-hint">${action === "incassa" ? `${esc(name)} ha pagato la vendita.` : `Il riordino da ${esc(name)} è stato pagato.`}</p>
      ${action === "incassa" ? methods() : ""}
      <button class="rec-send" type="submit">Conferma</button></form>`;
  }

  dialog.addEventListener("click", async (event) => {
    if (event.target === dialog) return dialog.close();
    const el = event.target.closest("button");
    if (!el) return;
    if (el.id === "recClose") return dialog.close();
    if (el.dataset.tipo) { type = el.dataset.tipo; return showForm(); }
    if (el.dataset.step) {
      const field = body.querySelector('[name="quantita"]');
      field.value = Math.max(1, (parse(field.value) || 0) + Number(el.dataset.step));
      return refresh();
    }
    if (el.dataset.annulla) {
      if (el.dataset.sicuro) return void send({ azione: "annulla", bersaglio: el.dataset.annulla });
      el.dataset.sicuro = "1";
      el.textContent = "Tocca per confermare";
      setTimeout(() => { if (el.isConnected) { delete el.dataset.sicuro; el.textContent = "Annulla"; } }, 4000);
      return;
    }
    if (el.dataset.esci !== undefined) {
      call({ azione: "esci" }).catch(() => {});
      saveAccess(null);
      showLogin();
    }
  });

  dialog.addEventListener("input", refresh);

  dialog.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    if (busy) return;
    if (form.dataset.form === "chiudi") {
      return void send({ azione: form.dataset.azione, riga: Number(form.dataset.riga), nome: form.dataset.nome, metodo: new FormData(form).get("metodo") });
    }
    if (form.dataset.form === "movimento") {
      const missing = [...form.elements].find((el) => el.willValidate && !el.checkValidity());
      if (missing) {
        const details = missing.closest("details");
        if (details) details.open = true;
        missing.focus();
        return message(`Compila: ${missing.closest(".rec-field")?.querySelector("span,legend")?.textContent || "i campi"}.`, "error");
      }
      return void send(payload(form));
    }
    // accesso
    const button = form.querySelector(".rec-send");
    const f = Object.fromEntries(new FormData(form));
    busy = true;
    button.disabled = true;
    button.textContent = "Controllo…";
    try {
      const r = await call({ azione: "accedi", nome: f.nome, pin: f.pin });
      if (!r.ok) { form.elements.pin.value = ""; return message(r.errore, "error"); }
      saveAccess({ gettone: r.gettone, nome: r.nome });
      busy = false;
      open();
    } catch (error) {
      message(error.message, "error");
    } finally {
      busy = false;
      button.disabled = false;
      if (button.isConnected) button.textContent = "Entra";
    }
  });

  saveAccess(access);
})();
