# Better Webmail for mailbox.org

Inoffizielle Browser-Erweiterung für Chrome und Firefox (Manifest V3), die der mailbox.org-Webmail (OX App Suite 8) ein paar Funktionen hinzufügt. Kein offizielles Produkt von mailbox.org.

- **Avatar-Auswahl:** Ein Klick auf den Avatar wählt die Mail aus (Häkchen statt Bild), ohne sie zu öffnen. Shift-Klick wählt einen Bereich.
- **Öffnen ohne Auswählen (abschaltbar):** Ein Klick auf eine Mail öffnet sie nur. Ausgewählt wird per Strg/Cmd-, Shift- oder Avatar-Klick, immer mit Häkchen, und die gerade gelesene Mail landet dabei nicht mit in der Auswahl. Ganz links in der Aktionsleiste hebt ein Button die Auswahl wieder auf.
- **Hover-Aktionen:** Beim Überfahren einer Zeile erscheint eine Leiste mit frei wählbaren Buttons: Archivieren, Löschen, Gelesen/Ungelesen, Stern (Kategorie oder Farbmarkierung), Spam/Kein Spam, Verschieben, Antworten, Allen antworten, Weiterleiten. Buttons, die OX für eine Mail nicht anbietet (z. B. Archivieren im Archiv), blendet die Leiste aus.
- **Favicon-Badge:** Die Zahl ungelesener Mails im Posteingang erscheint als Badge auf dem Tab-Symbol.
- **Zahl im Tab-Titel (optional):** Die Zahl ungelesener Mails steht in Klammern vor dem Tab-Titel, z. B. „(3) Posteingang“.

Alles lässt sich auf der Einstellungsseite einstellen (Toolbar-Symbol oder Add-on-Einstellungen): welche Buttons in der Hover-Leiste erscheinen, in welcher Reihenfolge (mit Live-Vorschau), was der Stern setzt und wie das Favicon-Badge aussieht.

## Aufbau

```
manifest.json                 gemeinsames Manifest (build.mjs passt es je Browser an)
src/shared/defaults.js        Standard-Einstellungen, Katalog der Hover-Buttons, Laden/Migration
src/shared/icons.js           Bootstrap-Icons (wie im OX-UI)
src/content/main.js           Einstieg: Einstellungen laden, Badge starten, Seiten-Code einschleusen
src/content/favicon-badge.js  Favicon-Badge (liest nur das DOM)
src/content/title-count.js    Zahl ungelesener Mails im Tab-Titel
src/page/mail-enhancements.js Avatar-Auswahl & Hover-Aktionen; läuft als web_accessible_resource im Seitenkontext
src/options/                  Einstellungsseite (eigener Tab, auch als Toolbar-Popup)
scripts/build.mjs             baut dist/chrome, dist/firefox und die ZIP-Pakete
scripts/make-icons.mjs        erzeugt icons/*.png
scripts/check.mjs             statische Prüfung (Syntax, Manifest, Dateien, AMO-Metadaten)
scripts/cws-publish.mjs       Chrome Web Store: hochladen + einreichen bzw. Status (--status)
test/e2e.mjs                  End-to-End-Test: lädt dist/chrome in Chromium gegen einen OX-Nachbau (test/mock-ox.mjs)
.github/workflows/ci.yml      GitHub Actions: prüfen, bauen, linten, E2E, Release
reference/                    die ursprünglichen Userscripts
```

**Warum Seitenkontext?** OX 8 besteht aus ES-Modulen ohne globales `require()`. Damit Archivieren, Löschen usw. genau wie die Toolbar funktionieren (Rückfragen, Konversationen, Papierkorb-Logik), lädt `mail-enhancements.js` per `import()` OX' eigene Module. Das geht nur aus der Seite heraus: `main.js` hängt die Datei als `<script src="chrome-extension://…">` ein (Inline-Scripts blockiert Chrome bei MV3 über die CSP der Erweiterung). Die Module werden erst geladen, wenn die Mail-Liste sichtbar ist, weil ein `import()` während des OX-Boots die Anmeldung zerstört.

## Bauen

Node 22 oder neuer:

```sh
npm ci
npm run check        # Syntax, Manifest, referenzierte Dateien
npm run build        # dist/chrome, dist/firefox + ZIPs
npm run lint:firefox # web-ext lint
npm run test:e2e     # braucht Chromium von Playwright: npx playwright install --with-deps chromium
npm test             # alles zusammen
```

## Automatische Builds

GitHub Actions baut jeden Push und Pull Request: statische Prüfung, Build, `web-ext lint` und der End-to-End-Test in Chromium. Die ZIP-Pakete und Test-Screenshots hängen als Artefakte am Lauf.

**Release:** Version in `manifest.json` **und** `package.json` erhöhen, committen, dann `git tag vX.Y.Z && git push --tags`. Der Workflow legt ein GitHub-Release mit beiden ZIPs an und reicht die Firefox-Version bei addons.mozilla.org als öffentlichen Eintrag (listed) ein, sofern die Secrets `AMO_JWT_ISSUER` und `AMO_JWT_SECRET` gesetzt sind. Store-Texte, Kategorie und Lizenz für Firefox stehen in `amo-metadata.json`. Jede Versionsnummer lässt sich bei AMO nur einmal verwenden.

**Chrome Web Store:** Bei jedem Tag lädt der Job „Chrome Web Store“ die Chrome-ZIP über die Chrome Web Store API v2 hoch und reicht sie zur Prüfung ein (`scripts/cws-publish.mjs`). Er braucht die Secrets `CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID` und `CWS_SERVICE_ACCOUNT_KEY` (JSON-Schlüssel eines Service-Accounts, der im Developer Dashboard unter Publisher → Einstellungen eingetragen ist). Wartet im Store noch eine ältere Version auf die Prüfung, bricht der Job ab und lässt sich nach der Freigabe einzeln neu starten. Den Workflow „Chrome Web Store Status“ kannst du von Hand starten, um die Secrets zu prüfen, ohne etwas hochzuladen.

## Installieren (Entwicklung)

**Chrome / Edge / Arc / Dia:** `chrome://extensions` öffnen → Entwicklermodus an → „Entpackte Erweiterung laden“ → `dist/chrome` wählen.

**Firefox:** `about:debugging#/runtime/this-firefox` → „Temporäres Add-on laden“ → `dist/firefox/manifest.json` wählen. Temporäre Add-ons verschwinden beim Neustart. Dauerhaft geht es nur mit einem signierten Paket (`dist/better-mailbox-org-firefox-*.zip` auf addons.mozilla.org als „selbst verteilt“ hochladen) oder in Firefox Developer Edition/Nightly mit `xpinstall.signatures.required = false`.

Falls die Erweiterung in Firefox nichts tut: im Add-on-Menü der Seite den Zugriff auf `mailbox.org` erlauben.

**Wichtig:** Die alten Userscripts in Violentmonkey/Tampermonkey vorher deaktivieren, sonst laufen beide Varianten parallel.

## Fehlersuche

In der Konsole der Webmail (F12) nach `better-mailbox` filtern. Erwartete Reihenfolge:

1. `[better-mailbox] geladen, warte auf fertig geladene Mail-Liste …`
2. `[better-mailbox] Mail-Liste da, lade OX-Module …`
3. `[better-mailbox] Mail-Erweiterungen aktiv (OX 8)`

Das Favicon-Badge loggt auf Debug-Ebene (`[better-mailbox/badge]`, in der Konsole „Ausführlich“ aktivieren).

## Datenschutz

Die Erweiterung erhebt und überträgt keine Daten. Siehe [PRIVACY.md](PRIVACY.md).

## Lizenz

[MIT](LICENSE)
