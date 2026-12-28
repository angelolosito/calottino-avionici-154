/**
 * CALOTTINO AVIONICI 154 - registrazione movimenti dal sito
 *
 * Il sito (GitHub Pages) manda qui vendite, omaggi, riordini, spese e soci.
 * Lo script controlla nome e PIN, scrive nel foglio e tiene il "Registro_App".
 * Vive dentro il Foglio Google: Estensioni > Apps Script.
 *
 * Accessi: nel foglio, menu "Calottino" > "Aggiungi operatore o cambia PIN".
 * I PIN non stanno nel foglio (che è pubblico in lettura): nelle proprietà
 * dello script c'è solo la loro impronta.
 *
 * Dopo una modifica: Esegui il deployment > Gestisci deployment > matita >
 * Nuova versione. Così l'indirizzo usato dal sito resta lo stesso.
 */

const PRIMA = 4; // prima riga di dati in tutti i fogli
const FOGLI = {
  vendite: { nome: 'Vendite_Patch', ultima: 303, colonne: 12, chiave: 2, vuota: { 3: 'Vendita', 9: 'Sì' }, formule: [6, 7, 8] },
  acquisti: { nome: 'Acquisti_Patch', ultima: 203, colonne: 9, chiave: 4, vuota: { 8: 'Da pagare' }, formule: [5, 6] },
  spese: { nome: 'Spese_Categoria', ultima: 203, colonne: 8, chiave: 4, vuota: { 7: 'Sì' }, formule: [] },
};
const REGISTRO = 'Registro_App';
const METODI = ['Contanti', 'Bonifico', 'Satispay', 'PayPal', 'Revolut Angelo', 'Altro'];
const CATEGORIE = ['Internet/WiFi', 'Pranzo di categoria', 'Materiale ufficio', 'Regali/Lieti eventi', 'Patch/acquisti', 'Altro'];
const GIORNI_SESSIONE = 60;

// ---------- menu nel foglio ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Calottino')
    .addItem('Aggiungi operatore o cambia PIN', 'menuOperatore')
    .addItem('Togli operatore', 'menuTogli')
    .addToUi();
}

function chiedi_(titolo, testo) {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt(titolo, testo, ui.ButtonSet.OK_CANCEL);
  return r.getSelectedButton() === ui.Button.OK ? r.getResponseText().trim() : null;
}

function menuOperatore() {
  const ui = SpreadsheetApp.getUi();
  const nome = chiedi_('Operatore', 'Nome da usare per accedere al sito (es. Losito)');
  if (!nome) return;
  const pin = chiedi_('PIN di ' + nome, 'Scegli un PIN da 6 a 10 cifre');
  if (pin === null) return;
  if (!/^\d{6,10}$/.test(pin)) return ui.alert('Il PIN deve avere da 6 a 10 cifre. Non ho salvato niente.');
  salvaOperatore_(nome, pin);
  ui.alert('Fatto: ' + nome + ' può accedere dal sito.');
}

function menuTogli() {
  const nome = chiedi_('Togli operatore', 'Nome da togliere');
  if (!nome) return;
  const p = PropertiesService.getScriptProperties();
  const c = chiaveNome_(nome);
  if (!p.getProperty('op_' + c)) return SpreadsheetApp.getUi().alert('Operatore non trovato.');
  p.deleteProperty('op_' + c);
  chiudiSessioni_(c);
  SpreadsheetApp.getUi().alert('Tolto: ' + nome);
}

// ---------- accesso ----------
function chiaveNome_(n) { return String(n || '').normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toLowerCase(); }

function impronta_(sale, pin) {
  let v = sale + '|' + pin;
  for (let i = 0; i < 200; i++) {
    v = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sale + v, Utilities.Charset.UTF_8));
  }
  return v;
}

function salvaOperatore_(nome, pin) {
  const c = chiaveNome_(nome), sale = Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperty('op_' + c, JSON.stringify({ nome: nome, sale: sale, pin: impronta_(sale, pin) }));
  chiudiSessioni_(c);
}

function chiudiSessioni_(chiave) {
  const p = PropertiesService.getScriptProperties(), tutte = p.getProperties(), ora = Date.now();
  Object.keys(tutte).forEach(function (k) {
    if (k.indexOf('se_') !== 0) return;
    const s = JSON.parse(tutte[k]);
    if (s.c === chiave || s.fine < ora) p.deleteProperty(k);
  });
}

function accedi_(x) {
  const c = chiaveNome_(x.nome), cache = CacheService.getScriptCache(), kb = 'tentativi_' + c;
  const n = Number(cache.get(kb) || 0);
  if (n >= 5) return { errore: 'Troppi tentativi. Riprova tra 15 minuti.' };
  const p = PropertiesService.getScriptProperties(), op = c ? JSON.parse(p.getProperty('op_' + c) || 'null') : null;
  if (!op || impronta_(op.sale, String(x.pin || '')) !== op.pin) {
    if (c) cache.put(kb, String(n + 1), 900);
    return { errore: 'Nome o PIN non corretti.' };
  }
  cache.remove(kb);
  chiudiSessioni_(''); // toglie solo quelle scadute
  const gettone = Utilities.getUuid() + Utilities.getUuid();
  p.setProperty('se_' + gettone, JSON.stringify({ c: c, fine: Date.now() + GIORNI_SESSIONE * 86400000 }));
  return { ok: true, gettone: gettone, nome: op.nome };
}

function operatore_(gettone) {
  if (!/^[0-9a-f-]{72}$/.test(String(gettone || ''))) return null;
  const p = PropertiesService.getScriptProperties(), s = JSON.parse(p.getProperty('se_' + gettone) || 'null');
  if (!s || s.fine < Date.now()) return null;
  const op = JSON.parse(p.getProperty('op_' + s.c) || 'null');
  return op ? op.nome : null;
}

// ---------- ingresso ----------
function doGet() { return risposta_({ ok: true, servizio: 'Calottino Avionici 154' }); }

function doPost(e) {
  let x;
  try { x = JSON.parse(e.postData.contents); } catch (err) { return risposta_({ errore: 'Richiesta non valida.' }); }
  try { return risposta_(gestisci_(x || {})); }
  catch (err) {
    if (err && err.utente) return risposta_({ errore: err.utente });
    console.error(err);
    return risposta_({ errore: 'Errore dello script. Controlla il foglio prima di riprovare.' });
  }
}

function risposta_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function no_(testo) { throw { utente: testo }; }

const AZIONI = {
  vendita: vendita_, omaggio: omaggio_, riordino: riordino_, spesa: spesa_, socio: socio_,
  incassa: incassa_, paga: paga_, annulla: annulla_,
};

function gestisci_(x) {
  if (x.azione === 'accedi') return accedi_(x);
  const chi = operatore_(x.gettone);
  if (!chi) return { errore: 'Accesso scaduto. Entra di nuovo.', accesso: true };
  if (x.azione === 'esci') { PropertiesService.getScriptProperties().deleteProperty('se_' + x.gettone); return { ok: true }; }
  if (x.azione === 'ultime') return { ok: true, nome: chi, ultime: ultime_() };
  if (!Object.prototype.hasOwnProperty.call(AZIONI, x.azione)) return { errore: 'Azione sconosciuta.' };
  if (!/^[0-9a-f-]{36}$/.test(String(x.ref || ''))) return { errore: 'Richiesta senza numero.' };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return { errore: 'Un\'altra registrazione è in corso. Riprova.' };
  try {
    // Lo stesso invio arrivato due volte si scrive una volta sola.
    const gia = registro_().filter(function (r) { return r.ref === x.ref; })[0];
    if (gia) return { ok: true, messaggio: gia.descrizione, ultime: ultime_() };
    const f = AZIONI[x.azione](x);
    if (x.azione !== 'annulla') scriviRegistro_(x.ref, chi, x.azione, f);
    else segnaAnnullata_(f.riga, chi);
    SpreadsheetApp.flush();
    return { ok: true, messaggio: f.descrizione, ultime: ultime_() };
  } finally { lock.releaseLock(); }
}

// ---------- controlli sui dati ----------
function foglio_(nome) { return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome) || no_('Foglio ' + nome + ' non trovato.'); }
function testo_(v, max) {
  const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 200);
  return /^[=+\-@'\d]/.test(s) ? "'" + s : s; // mai formule, e niente testi letti come numeri o date
}
function pulito_(v) { return String(v == null ? '' : v).replace(/^'/, ''); }
function obbligo_(v, cosa) { return testo_(v) || no_('Manca: ' + cosa + '.'); }
function intero_(v, max, cosa) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : no_(cosa + ' non valida (da 1 a ' + max + ').');
}
function euro_(v, cosa) {
  const n = Math.round(Number(v) * 100) / 100;
  return v !== '' && v != null && isFinite(n) && n > 0 && n <= 20000 ? n : no_(cosa + ' non valido.');
}
function scelta_(v, lista, cosa) { return lista.indexOf(v) > -1 ? v : no_('Scegli: ' + cosa + '.'); }
function data_(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '')) || no_('Data non valida.');
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  if (d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) no_('Data non valida.');
  if (d.getTime() > Date.now()) no_('La data è nel futuro.');
  if (+m[1] < 2026) no_('La data è precedente al calottino.');
  return m[3] + '/' + m[2] + '/' + m[1];
}
function soldi_(n) { return n.toFixed(2).replace('.', ',') + ' €'; }

function disponibili_() {
  const s = function (nome, col, ultima) {
    return foglio_(nome).getRange(PRIMA, col, ultima - PRIMA + 1, 1).getValues().reduce(function (t, r) { return t + (Number(r[0]) || 0); }, 0);
  };
  return s('Acquisti_Patch', 4, 203) - s('Vendite_Patch', 4, 303) - s('Affidamenti_Patch', 6, 203);
}

// ---------- scrittura ----------
function scrivi_(tipo, valori) { // valori: { colonna: valore }
  const f = FOGLI[tipo], sh = foglio_(f.nome), n = f.ultima - PRIMA + 1;
  const righe = sh.getRange(PRIMA, 1, n, f.colonne).getValues();
  const i = righe.findIndex(function (r) { return r[0] === '' && r[f.chiave - 1] === '' && r[1] === ''; });
  if (i < 0) no_('Il foglio ' + f.nome + ' è pieno: vanno aggiunte righe con le formule.');
  const riga = PRIMA + i;
  Object.keys(valori).forEach(function (c) { sh.getRange(riga, Number(c)).setValue(valori[c]); });
  SpreadsheetApp.flush();
  return { tipo: tipo, riga: riga, firma: firma_(tipo, riga) };
}

// Le celle scritte a mano di una riga, per riconoscerla anche dopo un riordino.
function firmaDi_(tipo, valori) {
  const formule = FOGLI[tipo].formule;
  return JSON.stringify(valori.filter(function (v, i) { return formule.indexOf(i + 1) < 0; }));
}
function firma_(tipo, riga) {
  const f = FOGLI[tipo];
  return firmaDi_(tipo, foglio_(f.nome).getRange(riga, 1, 1, f.colonne).getDisplayValues()[0]);
}
function trova_(tipo, firma, riga) {
  const f = FOGLI[tipo];
  if (firma_(tipo, riga) === firma) return riga;
  const i = foglio_(f.nome).getRange(PRIMA, 1, f.ultima - PRIMA + 1, f.colonne).getDisplayValues()
    .findIndex(function (r) { return firmaDi_(tipo, r) === firma; });
  return i < 0 ? 0 : PRIMA + i;
}

// ---------- movimenti ----------
function vendita_(x) {
  const q = intero_(x.quantita, 500, 'Quantità'), prezzo = euro_(x.prezzo, 'Prezzo'), chi = obbligo_(x.acquirente, 'acquirente');
  const incassata = x.incassato !== false, metodo = incassata ? scelta_(x.metodo, METODI, 'metodo di pagamento') : '';
  const giorno = data_(x.data), ci = disponibili_();
  if (q > ci) no_('In magazzino ci sono solo ' + ci + ' patch.');
  const r = scrivi_('vendite', { 1: giorno, 2: chi, 3: 'Vendita', 4: q, 5: prezzo, 9: incassata ? 'Sì' : 'No', 10: metodo, 11: testo_(x.note) });
  r.descrizione = 'Vendita: ' + q + ' patch a ' + pulito_(chi) + ', ' + soldi_(q * prezzo) + (incassata ? ' ' + metodo : ' da incassare');
  return r;
}

function omaggio_(x) {
  const q = intero_(x.quantita, 100, 'Quantità'), chi = obbligo_(x.acquirente, 'destinatario');
  const giorno = data_(x.data), ci = disponibili_();
  if (q > ci) no_('In magazzino ci sono solo ' + ci + ' patch.');
  if (x.iscrizione) {
    if (soci_().every(function (s) { return chiaveNome_(s.nome) !== chiaveNome_(chi); })) no_(pulito_(chi) + ' non è tra i soci.');
    const gia = foglio_('Vendite_Patch').getRange(PRIMA, 1, 300, 3).getValues().some(function (r) {
      return r[2] === 'Omaggio iscrizione' && chiaveNome_(r[1]) === chiaveNome_(chi);
    });
    if (gia) no_(pulito_(chi) + ' ha già ricevuto l\'omaggio di iscrizione.');
  }
  const listino = Number(foglio_('Parametri').getRange('B8').getValue()) || 12;
  const r = scrivi_('vendite', { 1: giorno, 2: chi, 3: x.iscrizione ? 'Omaggio iscrizione' : 'Omaggio', 4: q, 5: listino, 9: 'Sì', 10: '', 11: testo_(x.note) });
  r.descrizione = 'Omaggio' + (x.iscrizione ? ' iscrizione' : '') + ': ' + q + ' patch a ' + pulito_(chi);
  return r;
}

function riordino_(x) {
  const q = intero_(x.quantita, 5000, 'Quantità'), costo = euro_(x.costo, 'Costo a patch'), da = obbligo_(x.fornitore, 'fornitore');
  const v = { 1: data_(x.data), 2: da, 3: testo_(x.descrizione), 4: q, 7: testo_(x.pagatoDa), 8: x.pagato ? 'Pagato' : 'Da pagare', 9: testo_(x.note) };
  // La formula usa il costo dei Parametri: se questo lotto costa diverso, scrivo il suo.
  if (Math.abs(costo - (Number(foglio_('Parametri').getRange('B6').getValue()) || 0)) > 0.001) v[5] = costo;
  const r = scrivi_('acquisti', v);
  r.descrizione = 'Riordino: ' + q + ' patch da ' + pulito_(da) + ', ' + soldi_(q * costo) + (x.pagato ? '' : ' da pagare');
  return r;
}

function spesa_(x) {
  const importo = euro_(x.importo, 'Importo'), cosa = obbligo_(x.descrizione, 'descrizione'), da = obbligo_(x.pagatoDa, x.entrata ? 'chi ha versato' : 'chi ha pagato');
  const r = scrivi_('spese', {
    1: data_(x.data), 2: scelta_(x.categoria, CATEGORIE, 'categoria'), 3: cosa, 4: x.entrata ? -importo : importo,
    5: da, 6: scelta_(x.metodo, METODI, 'metodo di pagamento'), 7: 'Sì', 8: testo_(x.note),
  });
  r.descrizione = (x.entrata ? 'Entrata: ' : 'Spesa: ') + pulito_(cosa) + ', ' + soldi_(importo);
  return r;
}

function soci_() {
  return foglio_('Persone_Quote').getRange(PRIMA, 1, 57, 4).getValues().map(function (r, i) {
    return { riga: PRIMA + i, id: Number(r[0]) || 0, nome: String(r[1]).trim(), dovuta: Number(r[2]) || 0, pagata: Number(r[3]) || 0 };
  }).filter(function (s) { return s.nome; });
}

// Nuovo socio, con o senza quota pagata; oppure quota di un socio già presente.
function socio_(x) {
  const nome = obbligo_(x.nome, 'nome del socio'), sh = foglio_('Persone_Quote'), soci = soci_();
  const paga = x.pagata !== false, giorno = data_(x.data), metodo = paga ? scelta_(x.metodo, METODI, 'metodo di pagamento') : '';
  const gia = soci.filter(function (s) { return chiaveNome_(s.nome) === chiaveNome_(nome); })[0];
  const quota = Number(foglio_('Parametri').getRange('B5').getValue()) || no_('Quota non trovata nei Parametri.');
  let riga;
  if (gia) {
    if (!paga) no_(gia.nome + ' è già tra i soci.');
    if (gia.pagata >= gia.dovuta) no_(gia.nome + ' ha già pagato la quota.');
    riga = gia.riga;
  } else {
    riga = Math.max.apply(null, soci.map(function (s) { return s.riga; }).concat(PRIMA - 1)) + 1;
    if (riga > 60) no_('L\'elenco dei soci è pieno.');
    const id = Math.max.apply(null, soci.map(function (s) { return s.id; }).concat(0)) + 1;
    const ve = foglio_('Venditori_Affidatari'), righe = ve.getRange(PRIMA, 1, 100, 2).getValues();
    const libera = righe.findIndex(function (r) { return r[1] === ''; });
    sh.getRange(riga, 1, 1, 2).setValues([[id, nome]]);
    sh.getRange(riga, 3).setFormula('=Parametri!$B$5');
    sh.getRange(riga, 5).setFormula('=D' + riga + '-C' + riga);
    sh.getRange(riga, 6).setFormula('=IF(D' + riga + '>=C' + riga + ';"Pagata";IF(D' + riga + '>0;"Parziale";"Da pagare"))');
    if (libera > -1) {
      ve.getRange(PRIMA + libera, 1).setValue('Componente');
      ve.getRange(PRIMA + libera, 2).setFormula('=Persone_Quote!B' + riga);
    }
  }
  if (paga) {
    sh.getRange(riga, 4).setValue(quota);
    sh.getRange(riga, 7, 1, 2).setValues([[giorno, metodo]]);
  }
  if (x.note) sh.getRange(riga, 9).setValue(testo_(x.note));
  return { tipo: 'soci', riga: riga, firma: '', descrizione: (gia ? 'Quota di ' + gia.nome : 'Nuovo socio: ' + pulito_(nome)) + (paga ? ', ' + soldi_(quota) + ' ' + metodo : ', quota da pagare') };
}

// Vendita lasciata "da incassare" che ora è stata pagata.
function incassa_(x) {
  const riga = intero_(x.riga, 303, 'Riga'), sh = foglio_('Vendite_Patch'), v = sh.getRange(riga, 1, 1, 12).getValues()[0];
  if (riga < PRIMA || String(v[1]).trim() !== String(x.nome || '').trim() || v[8] !== 'No') no_('La vendita è cambiata nel frattempo. Ricarica la pagina.');
  const metodo = scelta_(x.metodo, METODI, 'metodo di pagamento');
  sh.getRange(riga, 9, 1, 2).setValues([['Sì', metodo]]);
  return { tipo: 'stato', riga: riga, firma: '', descrizione: 'Incassata: ' + v[1] + ', ' + soldi_(Number(v[5]) || 0) + ' ' + metodo };
}

function paga_(x) {
  const riga = intero_(x.riga, 203, 'Riga'), sh = foglio_('Acquisti_Patch'), v = sh.getRange(riga, 1, 1, 9).getValues()[0];
  if (riga < PRIMA || !v[3] || String(v[1]).trim() !== String(x.nome || '').trim() || v[7] === 'Pagato') no_('Il riordino è cambiato nel frattempo. Ricarica la pagina.');
  sh.getRange(riga, 8).setValue('Pagato');
  return { tipo: 'stato', riga: riga, firma: '', descrizione: 'Pagato il riordino da ' + v[1] + ', ' + soldi_(Number(v[5]) || 0) };
}

// ---------- registro e annullo ----------
function foglioRegistro_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(REGISTRO);
  if (!sh) {
    sh = ss.insertSheet(REGISTRO, ss.getNumSheets());
    sh.getRange(1, 1, 1, 9).setValues([['Quando', 'Chi', 'Azione', 'Descrizione', 'Foglio', 'Riga', 'Stato', 'Invio', 'Contenuto']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function registro_() {
  const sh = foglioRegistro_(), n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, 9).getValues().map(function (r, i) {
    return { riga: i + 2, quando: r[0], chi: r[1], azione: r[2], descrizione: r[3], tipo: r[4], rigaDati: r[5], stato: r[6], ref: r[7], firma: r[8] };
  });
}
function scriviRegistro_(ref, chi, azione, f) {
  foglioRegistro_().appendRow([new Date(), testo_(chi), azione, testo_(f.descrizione, 300), f.tipo, f.riga, 'Registrato', ref, f.firma]);
}
function segnaAnnullata_(riga, chi) {
  foglioRegistro_().getRange(riga, 7).setValue('Annullato da ' + chi + ' il ' + Utilities.formatDate(new Date(), 'Europe/Rome', 'dd/MM/yyyy HH:mm'));
}
function ultime_() {
  return registro_().slice(-12).reverse().map(function (r) {
    return {
      ref: r.ref, quando: r.quando instanceof Date ? Utilities.formatDate(r.quando, 'Europe/Rome', 'dd/MM HH:mm') : String(r.quando),
      chi: r.chi, descrizione: r.descrizione, annullato: r.stato !== 'Registrato', annullabile: r.stato === 'Registrato' && !!FOGLI[r.tipo],
    };
  });
}

function annulla_(x) {
  const v = registro_().filter(function (r) { return r.ref === x.bersaglio; })[0] || no_('Registrazione non trovata.');
  if (v.stato !== 'Registrato') no_('È già stata annullata.');
  const f = FOGLI[v.tipo] || no_('Questa registrazione si corregge dal foglio.');
  const riga = trova_(v.tipo, v.firma, v.rigaDati);
  if (!riga) no_('La riga è stata modificata dopo la registrazione: correggila dal foglio.');
  const sh = foglio_(f.nome);
  for (let c = 1; c <= f.colonne; c++) {
    if (f.formule.indexOf(c) > -1) continue;
    if (f.vuota[c]) sh.getRange(riga, c).setValue(f.vuota[c]); else sh.getRange(riga, c).clearContent();
  }
  if (v.tipo === 'acquisti') sh.getRange(riga, 5).setFormula('=IF(D' + riga + '>0;Parametri!$B$6;"")');
  return { riga: v.riga, descrizione: 'Annullato: ' + v.descrizione };
}
