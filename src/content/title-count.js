/*
 * Tab-Titel: Zahl ungelesener Mails im Posteingang in Klammern voranstellen, z. B. „(3) Posteingang – mailbox.org“.
 * Läuft im Content-Script-Kontext. OX setzt den Titel beim Navigieren selbst neu; ein MutationObserver
 * auf <head> hängt die Zahl dann wieder davor. Bei 0 ungelesenen Mails bleibt der Titel unverändert.
 */
globalThis.BMO_titleCount = (() => {
    'use strict';
    const PREFIX = /^\(\d+\) /;
    const POLL_MS = 2000;

    let enabled = false;
    let count = null;
    let timer = 0;
    let observer = null;

    const baseTitle = () => document.title.replace(PREFIX, '');

    function apply() {
        const base = baseTitle();
        const want = enabled && count > 0 ? `(${count}) ${base}` : base;
        // Nur schreiben, wenn sich etwas ändert – sonst löst der eigene Observer endlos aus
        if (document.title !== want) document.title = want;
    }

    function tick() {
        const c = BMO_faviconBadge.readCount();
        if (c !== null) count = c;
        // Immer abgleichen, nicht nur bei geänderter Zahl: Wird der Tab im Hintergrund geladen
        // (z. B. als Essential-Tab in Zen beim Browserstart), kann eine Titeländerung am Observer
        // vorbeigehen. apply() schreibt nur bei Abweichung, kostet also nichts.
        apply();
    }

    function onVisible() {
        if (document.visibilityState === 'visible') tick();
    }

    function start() {
        if (!timer) timer = setInterval(tick, POLL_MS);
        if (!observer && document.head) {
            observer = new MutationObserver(apply);
            observer.observe(document.head, { subtree: true, childList: true, characterData: true });
        }
        document.addEventListener('visibilitychange', onVisible);
        count = null;
        tick();
    }

    function stop() {
        clearInterval(timer);
        timer = 0;
        if (observer) observer.disconnect();
        observer = null;
        document.removeEventListener('visibilitychange', onVisible);
        apply(); // Zahl wieder entfernen
    }

    function configure(cfg) {
        enabled = !!cfg.titleCount;
        if (enabled) start(); else if (timer || observer) stop();
    }

    return { configure };
})();
