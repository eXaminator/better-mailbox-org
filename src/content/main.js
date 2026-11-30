/*
 * Einstiegspunkt der Content-Scripts: liest die Einstellungen, startet das Favicon-Badge
 * und schleust die Mail-Erweiterungen in den Seitenkontext ein.
 */
(async () => {
    'use strict';
    if (globalThis.__bmoStarted) return;
    globalThis.__bmoStarted = true;

    let cfg = await BMO_loadSettings();

    // --- Favicon-Badge (DOM-basiert, Änderungen der Einstellungen greifen sofort) ---
    BMO_faviconBadge.configure(cfg);

    // --- Mail-Erweiterungen (Seitenkontext; Änderungen greifen nach dem Neuladen der Seite) ---
    // Ein <script type="module"> mit Inline-Code läuft im Kontext der Seite und kann so per import()
    // dieselben OX-Modul-Instanzen nutzen wie die App. mailbox.org setzt keine CSP, die das verhindert.
    if (cfg.avatarSelect || (cfg.hoverActions && cfg.hoverButtons.length)) {
        const pageCfg = {
            ...cfg,
            icons: BMO_ICONS,
            labels: Object.fromEntries(BMO_HOVER_BUTTONS.map((b) => [b.id, b.label]))
        };
        const s = document.createElement('script');
        s.type = 'module';
        s.textContent = '(' + BMO_pageMain.toString() + ')(' + JSON.stringify(pageCfg) + ');';
        (document.head || document.documentElement).appendChild(s);
        s.remove();
    }

    chrome.storage.onChanged.addListener(async (_changes, area) => {
        if (area !== 'sync') return;
        cfg = await BMO_loadSettings();
        BMO_faviconBadge.configure(cfg);
    });
})();
