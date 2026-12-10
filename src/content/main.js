/*
 * Einstiegspunkt der Content-Scripts: liest die Einstellungen, startet das Favicon-Badge
 * und schleust die Mail-Erweiterungen in den Seitenkontext ein.
 */
(async () => {
    'use strict';
    if (globalThis.__bmoStarted) return;
    globalThis.__bmoStarted = true;

    const BUILD = '__BMO_BUILD__'; // ersetzt scripts/build.mjs
    console.info('[better-mailbox] Build', BUILD);

    let cfg = await BMO_loadSettings();

    // --- Favicon-Badge und Zahl im Tab-Titel (DOM-basiert, Änderungen der Einstellungen greifen sofort) ---
    BMO_faviconBadge.configure(cfg);
    BMO_titleCount.configure(cfg);

    // --- Mail-Erweiterungen (Seitenkontext; Änderungen greifen nach dem Neuladen der Seite) ---
    // Die Datei läuft als <script src> im Kontext der Seite und kann so per import() dieselben
    // OX-Modul-Instanzen nutzen wie die App (siehe Kommentar in mail-enhancements.js).
    if (cfg.avatarSelect || cfg.openWithoutSelect || (cfg.hoverActions && cfg.hoverButtons.length)) {
        const pageCfg = {
            ...cfg,
            icons: BMO_ICONS,
            labels: Object.fromEntries(BMO_HOVER_BUTTONS.map((b) => [b.id, b.label])),
            build: BUILD
        };
        const s = document.createElement('script');
        s.src = chrome.runtime.getURL('src/page/mail-enhancements.js');
        // setAttribute statt dataset: In Firefox landet dataset-Zuweisung aus dem Content-Script
        // u. U. nur im Xray-Wrapper und ist für die Seite unsichtbar.
        s.setAttribute('data-bmo-config', JSON.stringify(pageCfg));
        s.onerror = () => console.error('[better-mailbox] Seiten-Script konnte nicht geladen werden', s.src);
        (document.head || document.documentElement).appendChild(s);
    }

    chrome.storage.onChanged.addListener(async (_changes, area) => {
        if (area !== 'sync') return;
        cfg = await BMO_loadSettings();
        BMO_faviconBadge.configure(cfg);
        BMO_titleCount.configure(cfg);
    });
})();
