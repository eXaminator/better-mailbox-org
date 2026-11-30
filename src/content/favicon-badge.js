/*
 * Favicon-Badge: Zahl ungelesener Mails im Posteingang (portiert aus dem Userscript „Unread-Favicon“ v1.2).
 * Läuft im Content-Script-Kontext; liest nur das DOM, braucht keine OX-Module.
 */
globalThis.BMO_faviconBadge = (() => {
    'use strict';
    const LOG = (...a) => console.debug('[better-mailbox/badge]', ...a);

    // Zähler des Posteingangs in der Ordnerliste (OX App Suite)
    const INBOX = 'li[data-id="default0/INBOX"]';
    const COUNTER = INBOX + ' .folder-counter';
    const POLL_MS = 2000;

    let cfg = null;
    let timer = 0;
    let originalIcon = null;
    let lastKey = null;     // count + Farben; bei Änderung neu zeichnen
    let drawSeq = 0;        // verhindert, dass ein langsames onload ein neueres Bild überschreibt

    function readCount() {
        // Ohne Ordnerliste kein Wert; ein leerer Zähler bedeutet 0
        if (!document.querySelector(INBOX)) return null;
        const el = document.querySelector(COUNTER);
        return el ? (parseInt(el.textContent.replace(/\D/g, ''), 10) || 0) : 0;
    }

    function currentLink() {
        return document.querySelector('link#favicon-ico') || document.querySelector('link[rel~="icon"]');
    }

    function setIcon(href) {
        const old = currentLink();
        // Neues <link> statt href-Änderung: manche Browser aktualisieren sonst den Tab nicht
        const link = document.createElement('link');
        link.id = 'favicon-ico';
        link.rel = 'icon';
        link.href = href;
        if (old) old.replaceWith(link); else document.head.appendChild(link);
    }

    function rememberOriginal() {
        if (originalIcon) return;
        const cur = currentLink();
        originalIcon = cur && !cur.href.startsWith('data:') ? cur.href : location.origin + '/appsuite/themes/default/favicon.ico';
    }

    function restore() {
        if (originalIcon) setIcon(originalIcon);
        lastKey = null;
    }

    function draw(count) {
        rememberOriginal();
        if (count === 0 && !cfg.faviconShowZero) { setIcon(originalIcon); return; }

        const seq = ++drawSeq;
        const img = new Image();
        // Lässt sich das Original nicht laden, steht das Badge eben allein im Tab
        img.onerror = () => { LOG('Favicon nicht ladbar:', originalIcon); if (seq === drawSeq) render(count, null); };
        img.onload = () => { if (seq === drawSeq) render(count, img); };
        img.src = originalIcon;
    }

    function render(count, img) {
        const c = document.createElement('canvas');
        c.width = c.height = 32;
        const ctx = c.getContext('2d');
        if (img) ctx.drawImage(img, 0, 0, 32, 32);
        const text = count > 99 ? '99+' : String(count);
        ctx.font = 'bold 18px sans-serif';
        const w = Math.max(18, ctx.measureText(text).width + 8);
        ctx.fillStyle = count === 0 ? cfg.faviconZeroColor : cfg.faviconColor;
        ctx.beginPath();
        ctx.roundRect(32 - w, 12, w, 20, 10);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 32 - w / 2, 23);
        setIcon(c.toDataURL('image/png'));
        LOG('Badge gesetzt:', text);
    }

    function update() {
        const count = readCount();
        if (count === null) return;
        const key = [count, cfg.faviconShowZero, cfg.faviconColor, cfg.faviconZeroColor].join('|');
        if (key === lastKey) return;
        lastKey = key;
        draw(count);
    }

    function configure(next) {
        cfg = next;
        if (cfg.faviconBadge) {
            if (!timer) timer = setInterval(update, POLL_MS);
            lastKey = null;
            update();
        } else if (timer) {
            clearInterval(timer);
            timer = 0;
            restore();
        }
    }

    return { configure, readCount };
})();
