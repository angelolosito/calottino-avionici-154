# Calottino Avionici 154

Sito statico in sola lettura per consultare dati del calottino, quote, patch, spese e statuto.

## Anteprima locale

```bash
python3 -m pip install -r requirements.txt
python3 scripts/excel_to_json.py
python3 -m http.server 8000 --directory docs
```

Poi apri `http://localhost:8000`.

## Aggiornamento dati (da dicembre 2026)

La fonte dei dati è il Foglio Google **Calottino Avionici – Gestione** (cartella Drive "Calottino Avionici"):

https://docs.google.com/spreadsheets/d/1-ch7xASWBDw6jYwldzQ-wLCqknyzoGAPvJZdrqe9oIQ/edit

- Il foglio è condiviso "chiunque abbia il link: lettore", così il sito può leggerlo.
- Il sito (`docs/sheets-data.js`) scarica i fogli in CSV a ogni apertura e ricalcola riepiloghi, cassa e magazzino. Ogni modifica al foglio compare subito: non servono commit, push o GitHub Actions.
- Le modifiche si fanno direttamente sul Foglio Google oppure chiedendole a Claude in chat (es. "Losito ha acquistato 2 patch a 10 €").
- `docs/data.json` resta solo come riserva (se Google non risponde) e come fonte dello statuto.
- Il file `calottino_categoria_gestione.xlsx` e lo script `aggiorna_sito.command` sono la vecchia procedura: non vanno più aggiornati.

## Pubblicazione gratis con link stabile

Il sito è pubblicato gratuitamente con GitHub Pages tramite GitHub Actions e l'artifact della cartella `docs/`.

Finché il repository e l'utente GitHub restano gli stessi, il link non cambia.

Impostazione una tantum su GitHub: `Settings` -> `Pages` -> `Build and deployment` -> `Source` -> `GitHub Actions`.
