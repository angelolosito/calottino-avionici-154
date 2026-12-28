# Calottino Avionici 154

Sito statico con la dashboard del calottino: movimenti, magazzino, andamento, soci e statuto. Chi gestisce il calottino può anche registrare vendite, omaggi, riordini, spese e soci, con nome e PIN.

Link: https://angelolosito.github.io/calottino-avionici-154/

## Da dove vengono i dati

L'unica fonte è il Foglio Google **Calottino Avionici – Gestione** (cartella Drive "Calottino Avionici"):

https://docs.google.com/spreadsheets/d/1-ch7xASWBDw6jYwldzQ-wLCqknyzoGAPvJZdrqe9oIQ/edit

- Il foglio è condiviso "chiunque abbia il link: lettore", così il sito può leggerlo.
- `docs/sheets-data.js` scarica i fogli in CSV a ogni apertura della pagina e ricalcola riepiloghi, cassa e magazzino. Ogni modifica al foglio compare ricaricando la pagina: non servono commit né push.
- Se Google non risponde, il sito mostra l'ultimo aggiornamento salvato nel browser.
- `docs/statuto.json` contiene lo statuto e i titoli della pagina.

## Registrare i movimenti

- `docs/registra.js` è la finestra "Registra" del sito. Manda i dati allo script indicato in `API_URL`.
- `script/Codice.gs` è la copia dello script "App Calottino Avionici", collegato al Foglio Google (Estensioni > Apps Script). Controlla nome e PIN, scrive nel foglio e tiene il foglio `Registro_App`.
- Operatori e PIN si gestiscono dal foglio, menu "Calottino". Qui e nel foglio non c'è nessun PIN.
- Dopo una modifica allo script: Esegui il deployment > Gestisci deployment > Nuova versione. Così l'indirizzo non cambia.

## Modificare il sito

I file del sito sono in `docs/`. Un push su `main` che tocca `docs/` pubblica il sito con GitHub Pages (workflow `Pubblica sito`). Dopo una modifica a `app.js`, `sheets-data.js` o `styles.css`, aggiorna il parametro `?v=` in `docs/index.html`, così i browser caricano subito la nuova versione.

Anteprima locale:

```bash
python3 -m http.server 8000 --directory docs
```

## Cartella `originali`

Foto originale della patch e statuto in Word, da cui sono stati ricavati logo e testo dello statuto.
