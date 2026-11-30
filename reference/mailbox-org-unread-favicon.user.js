// ==UserScript==
// @name         mailbox.org Unread-Favicon
// @namespace    homelab
// @version      1.2
// @description  Zeigt die Zahl ungelesener Mails im Posteingang als Badge auf dem Favicon (auch 0)
// @match        https://app.mailbox.org/appsuite/*
// @match        https://*.mailbox.org/appsuite/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';
  const LOG = (...a) => console.log('[mbo-badge]', ...a);
  LOG('gestartet');

  // Zähler des Posteingangs in der Ordnerliste (OX App Suite)
  const SEL = 'li[data-id="default0/INBOX"] .folder-counter';

  let originalIcon = null;
  let lastCount = null;

  function readCount() {
    // Ohne Ordnerliste kein Wert; ein leerer Zähler bedeutet 0
    if (!document.querySelector('li[data-id="default0/INBOX"]')) return null;
    const el = document.querySelector(SEL);
    return el ? (parseInt(el.textContent.replace(/\D/g, ''), 10) || 0) : 0;
  }

  function setIcon(href) {
    const old = document.querySelector('link#favicon-ico') || document.querySelector('link[rel~="icon"]');
    const link = document.createElement('link');
    link.id = 'favicon-ico';
    link.rel = 'icon';
    link.href = href;
    if (old) old.replaceWith(link); else document.head.appendChild(link);
  }

  function draw(count) {
    if (!originalIcon) {
      const cur = document.querySelector('link#favicon-ico') || document.querySelector('link[rel~="icon"]');
      originalIcon = cur ? cur.href : '/appsuite/themes/default/favicon.ico';
    }

    const img = new Image();
    img.onerror = () => LOG('Favicon nicht ladbar:', originalIcon);
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 32, 32);
      const text = count > 99 ? '99+' : String(count);
      ctx.font = 'bold 18px sans-serif';
      const w = Math.max(18, ctx.measureText(text).width + 8);
      ctx.fillStyle = count === 0 ? '#6b7280' : '#d93025'; // <- Farbe für 0 / für ungelesene
      ctx.beginPath();
      ctx.roundRect(32 - w, 12, w, 20, 10);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 32 - w / 2, 23);
      setIcon(c.toDataURL('image/png'));
      LOG('Badge gesetzt:', text);
    };
    img.src = originalIcon;
  }

  function update() {
    const count = readCount();
    if (count === null || count === lastCount) return;
    LOG('ungelesen im Posteingang:', count);
    lastCount = count;
    draw(count);
  }

  setInterval(update, 3000);
  update();
})();
