/*
 * Mail-Liste: Avatar-Auswahl & Hover-Aktionen (portiert aus dem Userscript v2.5).
 *
 * Läuft NICHT als Content-Script, sondern im Kontext der Seite: main.js hängt diese Datei als
 * <script src="chrome-extension://…"> ein (web_accessible_resources). Nur so kann sie per import()
 * OX' eigene ES-Module laden (gleiche URL = gleiche Instanz wie in der App).
 * Inline-Scripts gehen nicht: Chrome prüft sie bei MV3 gegen die CSP der Erweiterung und blockiert sie.
 * Die Einstellungen kommen als JSON im Attribut data-bmo-config des <script>-Elements.
 *
 * Für OX App Suite 8 (app.mailbox.org, Stand 2026-11). Genutzte Module:
 *   io.ox/mail/api.js, io.ox/mail/util.js, io.ox/core/extensions.js,
 *   io.ox/backbone/views/actions/util.js, io.ox/core/desktop.js, io.ox/mail/actions/categories.js
 * Dazu die Auswahl-Logik der Mail-Liste (app.listView.selection, io.ox/core/tk/list-selection), siehe „Öffnen ≠ Auswählen“.
 */
(function () {
    'use strict';
    const script = document.currentScript;
    const raw = script && script.getAttribute('data-bmo-config');
    if (!raw) { console.error('[better-mailbox] Seiten-Script ohne Einstellungen geladen – Abbruch'); return; }
    const CONFIG = JSON.parse(raw);
    script.remove();
    if (window.__bmoMailEnhancements) return;
    window.__bmoMailEnhancements = true;

    const TAG = '[better-mailbox]';
    const BASE = location.origin + '/appsuite/';
    const LIST = '.io-ox-mail-window ul.list-view.mail-item';
    const ITEM = LIST + ' > li.list-item.selectable';
    // Avatar eines Listeneintrags. OX zeichnet ihn je nach Layout an unterschiedlicher Stelle:
    // „horizontal“/„list“ (kompakte Zeilen): .list-item-column.column-1 > .avatar
    // „vertical“ (schmale Liste, Mail daneben): direkt im Inhalt des Eintrags, ohne Spalten
    // Darum nur „.avatar“, immer eingeschränkt auf Einträge der Mail-Liste (ITEM).
    const AVATAR = '.avatar';

    const BUTTONS = CONFIG.hoverButtons || [];
    const HOVER = CONFIG.hoverActions && BUTTONS.length > 0;
    const AVATARS = CONFIG.avatarSelect;
    const SEPARATE = CONFIG.openWithoutSelect; // Klick öffnet nur, Auswahl nur per Strg/Cmd/Shift/Avatar
    const CHECKS = AVATARS || SEPARATE;       // Häkchen auf dem Avatar für ausgewählte Mails
    if (!HOVER && !CHECKS) return;

    // Bootstrap-Icons (wie im OX-8-UI); kommen aus src/shared/icons.js über CONFIG
    const ICONS = {};
    for (const [name, inner] of Object.entries(CONFIG.icons || {})) {
        ICONS[name] = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true">' + inner + '</svg>';
    }

    // ---------- CSS ----------
    const css = [];
    if (AVATARS) css.push(`
${ITEM} ${AVATAR} { cursor: pointer; }
/* größere, unsichtbare Klickfläche um den Avatar (füllt die Zeilenhöhe; links Platz für den Ungelesen-Punkt).
   Erst nachdem syncChecks() den Avatar positioniert hat (data-bmo-pos), sonst läge sie über der ganzen Zeile. */
${ITEM} ${AVATAR}[data-bmo-pos]::before { content: ""; position: absolute; top: -10px; bottom: -10px; left: -10px; right: -10px; z-index: 1; cursor: pointer; }
/* Hover-Ring INNEN auf dem Avatar (::after über Bild/Initialen): ein äußerer Ring würde in der schmalen Ansicht
   oben vom Container abgeschnitten, weil der Avatar dort bündig an dessen Oberkante sitzt. */
${ITEM} ${AVATAR}[data-bmo-pos]::after {
    content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; z-index: 2;
    box-shadow: inset 0 0 0 2px var(--accent, #5e6da1); opacity: 0; transition: opacity .1s;
}
${ITEM} ${AVATAR}[data-bmo-pos]:hover::after { opacity: 1; }
`);
    if (CHECKS) css.push(`
${ITEM}.bmo-checked ${AVATAR} {
    background: #fff !important;
    color: rgb(91, 104, 154) !important;
    box-shadow: inset 0 0 0 1px rgba(0,0,0,.15);
    display: flex; align-items: center; justify-content: center;
}
${ITEM}.bmo-checked ${AVATAR} > :not(.bmo-check) { display: none !important; }
${AVATAR} > .bmo-check { display: none; }
${ITEM}.bmo-checked ${AVATAR} > .bmo-check { display: flex; width: 16px; height: 16px; }
${AVATAR} > .bmo-check svg { width: 16px; height: 16px; }
`);
    if (SEPARATE) css.push(`
/* Button „Auswahl aufheben“ ganz links in OX' Aktionsleiste (sieht aus wie deren Buttons: Klassen btn btn-toolbar) */
.bmo-clear-wrap { list-style: none; display: flex; align-items: center; flex: none; }
.bmo-clear-sel { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
.bmo-clear-sel:disabled { cursor: default; opacity: .45; }
.bmo-clear-sel svg { width: 18px; height: 18px; flex: none; }
.bmo-clear-sel .bmo-count { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
.bmo-clear-sel .bmo-count:empty { display: none; }
`);
    if (HOVER) css.push(`
${ITEM} { position: relative; }
.bmo-actions {
    position: absolute; right: 8px; top: 50%; transform: translateY(-50%);
    z-index: 5; display: none; gap: 2px; padding: 2px;
    border-radius: 6px; box-shadow: 0 1px 4px rgba(0,0,0,.25);
    background: var(--background, #fff); border: 1px solid rgba(128,128,128,.25);
    color: var(--text, #212529) !important;
}
${ITEM}:hover > .bmo-actions { display: flex; }
/* Layout „vertical“ (schmale Liste, mehrzeilige Einträge; OX setzt dort keine Klasse „small“): oben rechts statt mittig */
${ITEM}:not(.small) > .bmo-actions { top: 6px; transform: none; box-sizing: border-box; align-items: center; }
.bmo-actions button {
    all: unset; box-sizing: border-box; width: 28px; height: 28px;
    display: flex; align-items: center; justify-content: center;
    border-radius: 4px; cursor: pointer; color: var(--text, #212529) !important; opacity: .75;
}
.bmo-actions button:hover { opacity: 1; background: rgba(128,128,128,.25); }
.bmo-actions button.bmo-on { color: #e0a800 !important; opacity: 1; }
.bmo-actions button[hidden] { display: none !important; }
`);
    const style = document.createElement('style');
    style.id = 'bmo-style';
    style.textContent = css.join('\n');
    document.head.appendChild(style);

    // ---------- Start ----------
    // WICHTIG: OX-Module erst laden, wenn OX fertig gebootet hat (Mail-Liste sichtbar).
    // Ein import() während des Boots (z. B. direkt nach dem Login-Redirect) stört die Initialisierung
    // (pinia-Store noch nicht da) und OX leitet dann zurück zur Anmeldung.
    console.info(TAG, 'geladen, warte auf fertig geladene Mail-Liste …');
    function whenMailListReady() {
        return new Promise((resolve) => {
            const ready = () => document.querySelector(ITEM) && !document.querySelector('#background-loader.busy:not([style*="none"])');
            if (ready()) return resolve();
            const t = setInterval(() => { if (ready()) { clearInterval(t); resolve(); } }, 500);
        });
    }
    // OX-Module laden. Direktes import() klappt in Chrome. Firefox lädt import() aus einer moz-extension://-Datei
    // mit den Rechten der Erweiterung, und das scheitert. Dann übernimmt ein kleines Inline-Modul der Seite das
    // Laden und reicht die Module über eine einmalige window-Variable durch.
    let viaPage = false;
    function importModule(path) {
        if (viaPage) return importViaPage(path);
        return import(BASE + path).catch((e) => {
            console.info(TAG, 'import() direkt nicht möglich (' + (e && e.message) + '), lade über die Seite');
            viaPage = true;
            return importViaPage(path);
        });
    }
    function importViaPage(path) {
        return new Promise((resolve, reject) => {
            const key = '__bmoImport_' + Math.random().toString(36).slice(2);
            // Blockiert eine CSP das Inline-Modul, käme nie eine Antwort
            const timer = setTimeout(() => { delete window[key]; reject(new Error('Inline-Modul für ' + path + ' lief nicht (CSP?)')); }, 10000);
            window[key] = {
                resolve: (m) => { clearTimeout(timer); resolve(m); },
                reject: (e) => { clearTimeout(timer); reject(e); }
            };
            const s = document.createElement('script');
            s.type = 'module';
            s.textContent = 'const h = window[' + JSON.stringify(key) + ']; delete window[' + JSON.stringify(key) + '];\n' +
                'import(' + JSON.stringify(BASE + path) + ').then(h.resolve, h.reject);';
            document.head.appendChild(s);
            s.remove();
        });
    }
    const errText = (e) => (e && (e.message || String(e))) || 'unbekannter Fehler';

    whenMailListReady()
        .then(() => new Promise((r) => setTimeout(r, 1500))) // OX nach dem ersten Rendern noch kurz in Ruhe lassen
        .then(async () => {
            console.info(TAG, 'Mail-Liste da, lade OX-Module …');
            const api = await importModule('io.ox/mail/api.js'); // zuerst allein: entscheidet, ob direkt oder über die Seite
            return Promise.all([
                api,
                importModule('io.ox/mail/util.js'),
                importModule('io.ox/core/extensions.js'),
                importModule('io.ox/backbone/views/actions/util.js'),
                importModule('io.ox/core/desktop.js').catch((e) => { console.warn(TAG, 'desktop.js: ' + errText(e)); return {}; })
            ]);
        })
        .then(([apiMod, utilMod, extMod, actMod, deskMod]) => {
            // categories.js erst beim ersten Klick auf den Stern laden
            const loadCategories = () => importModule('io.ox/mail/actions/categories.js');
            init(apiMod.default, utilMod, extMod.default, actMod, deskMod.ox || window.ox, loadCategories);
        })
        .catch((e) => console.error(TAG, 'Start fehlgeschlagen: ' + errText(e), e));

    function init(api, util, ext, actions, ox, categories) {
        const notify = (msg) => { console.warn(TAG, msg); };

        function mailApp() {
            try {
                const cur = ox && ox.ui && ox.ui.App && ox.ui.App.getCurrentApp();
                return cur && cur.get && cur.get('name') === 'io.ox/mail' ? cur : null;
            } catch (e) { return null; }
        }

        // Mails einer Zeile: bei Konversationen alle Mails (wie die Toolbar).
        // single = nur die Mail, für die die Zeile steht (für Antworten/Weiterleiten)
        function resolve(li, single) {
            const cid = li.getAttribute('data-cid');
            if (!cid) return [];
            const app = mailApp();
            const threaded = !single && (app && app.isThreaded ? app.isThreaded() : true);
            let list = api.resolve([cid], threaded) || [];
            if (!list.length) list = api.resolve([cid], !threaded) || [];
            return single ? list.slice(0, 1) : list;
        }

        function batonFor(list) {
            const app = mailApp();
            return ext.Baton({ data: list, app, folder_id: app && app.folder ? app.folder.get() : list[0].folder_id });
        }

        function invoke(ref, li, single) {
            const list = resolve(li, single);
            if (!list.length) return notify('Keine Daten für ' + li.dataset.cid);
            Promise.resolve(actions.invoke(ref, batonFor(list))).then((ok) => { if (ok === false) notify(ref + ' nicht möglich'); });
        }

        // Bietet OX die Aktion für diese Mails an? Gleiche Prüfung wie die Toolbar.
        // Im Zweifel (Fehler) true, damit kein Button grundlos verschwindet.
        function available(ref, list) {
            if (!list.length) return Promise.resolve(false);
            return new Promise((done) => {
                try {
                    actions.checkAction(ref, batonFor(list)).then(() => done(true), () => done(false));
                } catch (e) {
                    console.debug(TAG, 'checkAction', ref, e);
                    done(true);
                }
            });
        }

        // Buttons, die direkt eine OX-Aktion auslösen
        const REFS = {
            archive: 'io.ox/mail/actions/archive',
            delete: 'io.ox/mail/actions/delete',
            move: 'io.ox/mail/actions/move',
            reply: 'io.ox/mail/actions/reply',
            replyAll: 'io.ox/mail/actions/reply-all',
            forward: 'io.ox/mail/actions/forward'
        };
        const SINGLE = new Set(['reply', 'replyAll', 'forward']);
        const SPAM = 'io.ox/mail/actions/spam';
        const NOSPAM = 'io.ox/mail/actions/nospam';

        function favoriteId() {
            const badge = [...document.querySelectorAll('.cd-badge[data-id]')]
                .find((b) => b.textContent.trim() === CONFIG.favoriteCategoryName);
            return badge ? badge.dataset.id : (CONFIG.favoriteCategoryId || null);
        }

        function isFavorite(list) {
            if (CONFIG.favoriteMode === 'color') return list.some((m) => String(m.color_label || 0) === String(CONFIG.favoriteColor));
            const id = favoriteId();
            return !!id && list.some((m) => (m.user || []).includes(id));
        }

        const ACTIONS = {
            ...Object.fromEntries(Object.entries(REFS).map(([id, ref]) => [id, (li) => invoke(ref, li, SINGLE.has(id))])),
            spam: (li, btn) => invoke(btn.dataset.ref || SPAM, li),
            seen: (li) => {
                const list = resolve(li);
                if (!list.length) return;
                if (list.some(util.isUnseen)) api.markRead(list); else api.markUnread(list);
            },
            favorite: (li) => {
                const list = resolve(li);
                if (!list.length) return;
                const on = isFavorite(list);
                if (CONFIG.favoriteMode === 'color') {
                    api.changeColor(list, on ? '0' : String(CONFIG.favoriteColor));
                    return;
                }
                const id = favoriteId();
                if (!id) return notify('Kategorie „' + CONFIG.favoriteCategoryName + '“ nicht gefunden – bitte die Kategorie-ID in den Einstellungen eintragen');
                categories().then((mod) => {
                    if (!mod || !mod.onChange) return notify('Kategorien-Modul nicht gefunden');
                    mod.onChange(list, on ? { add: [], remove: [id] } : { add: [id], remove: [] });
                }).catch((e) => notify('Kategorien-Modul: ' + e.message));
            }
        };

        // ---------- Hover-Leiste (ein Element, wandert in die Zeile unter der Maus) ----------
        const bar = document.createElement('div');
        bar.className = 'bmo-actions';
        const BUTTON_ICONS = { archive: 'archive', delete: 'trash', seen: 'envelope', favorite: 'star', spam: 'spam', move: 'move', reply: 'reply', replyAll: 'replyAll', forward: 'forward' };
        for (const b of BUTTONS) {
            if (!ACTIONS[b]) continue;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.dataset.bmo = b;
            btn.title = (CONFIG.labels && CONFIG.labels[b]) || b;
            btn.innerHTML = ICONS[BUTTON_ICONS[b]] || '';
            bar.appendChild(btn);
        }
        const seenBtn = bar.querySelector('[data-bmo="seen"]');
        const favBtn = bar.querySelector('[data-bmo="favorite"]');
        const spamBtn = bar.querySelector('[data-bmo="spam"]');
        const refButtons = [...bar.querySelectorAll('button')].filter((b) => REFS[b.dataset.bmo]);
        let hoverSeq = 0;

        // Layout „vertical“: Zeile 1 (Absender, Datum) und Zeile 2 (Betreff, Büroklammer, Antwortzahl, Flags) haben
        // rechts Infos. Die Leiste wird so hoch wie beide Zeilen zusammen, damit nichts darunter hervorschaut.
        // Kompakte Zeilen („small“) behalten die CSS-Ausrichtung (vertikal mittig).
        function placeBar(li) {
            bar.style.top = '';
            bar.style.height = '';
            if (li.classList.contains('small')) return;
            const rows = li.querySelectorAll('.list-item-row');
            if (rows.length < 2) { console.debug(TAG, 'placeBar: weniger als 2 .list-item-row gefunden', rows.length); return; }
            const box = li.getBoundingClientRect();
            const top = Math.max(2, rows[0].getBoundingClientRect().top - box.top - 3);
            const bottom = Math.min(box.height - 2, rows[1].getBoundingClientRect().bottom - box.top + 3);
            if (bottom - top < 34) { console.debug(TAG, 'placeBar: Zeilen zu niedrig', { top, bottom }); return; } // nicht kleiner als eine Button-Reihe
            bar.style.top = top + 'px';
            bar.style.height = (bottom - top) + 'px';
        }

        function updateBar(li) {
            const seq = ++hoverSeq;
            const list = resolve(li);

            // Buttons ausblenden, die OX für diese Mail nicht anbietet (z. B. Archivieren im Archiv)
            for (const btn of refButtons) {
                const id = btn.dataset.bmo;
                available(REFS[id], SINGLE.has(id) ? list.slice(0, 1) : list)
                    .then((ok) => { if (seq === hoverSeq) btn.hidden = !ok; });
            }
            // Spam im Spam-Ordner wird zu „Kein Spam“
            if (spamBtn) {
                Promise.all([available(SPAM, list), available(NOSPAM, list)]).then(([spam, nospam]) => {
                    if (seq !== hoverSeq) return;
                    spamBtn.hidden = !spam && !nospam;
                    spamBtn.dataset.ref = spam || !nospam ? SPAM : NOSPAM;
                    spamBtn.title = spamBtn.dataset.ref === SPAM ? 'Als Spam markieren' : 'Kein Spam';
                    spamBtn.innerHTML = spamBtn.dataset.ref === SPAM ? ICONS.spam : ICONS.noSpam;
                });
            }
            if (seenBtn) {
                const unseen = list.some(util.isUnseen);
                seenBtn.title = unseen ? 'Als gelesen markieren' : 'Als ungelesen markieren';
                seenBtn.innerHTML = unseen ? ICONS.envelopeOpen : ICONS.envelope;
            }
            if (favBtn) {
                const fav = isFavorite(list);
                const name = CONFIG.favoriteMode === 'color' ? 'Farbmarkierung' : CONFIG.favoriteCategoryName;
                favBtn.title = (fav ? 'Entfernen aus: ' : 'Hinzufügen zu: ') + name;
                favBtn.innerHTML = fav ? ICONS.starFill : ICONS.star;
                favBtn.classList.toggle('bmo-on', fav);
            }
        }

        if (HOVER) {
            document.addEventListener('mouseover', (e) => {
                const li = e.target.closest && e.target.closest(ITEM);
                if (!li || bar.parentElement === li) return;
                li.appendChild(bar);
                placeBar(li);
                updateBar(li);
            }, true);
        }

        // ---------- Öffnen ≠ Auswählen ----------
        // OX kennt selbst den Unterschied zwischen „nur geöffnet“ und „ausgewählt“: Eine Zeile mit „selected no-checkbox“
        // ist nur geöffnet. Strg/Cmd- oder Checkbox-Klick (pickMultiple) nimmt solche Zeilen aus der Auswahl, statt sie
        // mitzunehmen; Shift (pickRange) und „Alle auswählen“ machen sie zu echten Auswahlen. Nur OX' eigener Modus
        // „alternative“ setzt die Klasse aber auch – im Standardmodus nicht. Darum ergänzen wir pickSingle() (einfacher Klick,
        // Pfeiltasten, nächste Mail nach dem Löschen) und set() (Wiederherstellen der Auswahl) um genau diese Markierung.
        let lastOpened = null; // zuletzt nur geöffnete Mail (für „Auswahl aufheben“)
        const nodeOf = (x) => x && (x.jquery ? x[0] : x);
        const selectedItems = () => [...document.querySelectorAll(ITEM + '.selected')];
        const checkedItems = () => selectedItems().filter((li) => !li.classList.contains('no-checkbox'));
        function markOpened(li) {
            if (!li || !li.classList) return;
            li.classList.add('no-checkbox');
            lastOpened = li.dataset.cid;
        }
        function selection() {
            const app = mailApp();
            return app && app.listView && app.listView.selection;
        }
        let separate = false; // true, sobald die OX-Auswahl ergänzt ist
        function patchSelection() {
            if (!SEPARATE) return null;
            const sel = selection();
            if (!sel || typeof sel.pickSingle !== 'function' || typeof sel.set !== 'function') return null;
            if (sel.__bmoPatched) return sel;
            sel.__bmoPatched = true;
            const pickSingle = sel.pickSingle;
            const set = sel.set;
            sel.pickSingle = function (item) {
                const r = pickSingle.apply(this, arguments);
                markOpened(nodeOf(item));
                return r;
            };
            sel.set = function () {
                const before = new Set(checkedItems().map((li) => li.dataset.cid));
                const r = set.apply(this, arguments);
                const now = selectedItems();
                // eine einzelne Mail, die vorher nicht angehakt war = geöffnet (z. B. nach dem Neuladen der Liste)
                if (now.length === 1 && !before.has(now[0].dataset.cid)) markOpened(now[0]);
                return r;
            };
            // Stand beim Start: eine einzelne ausgewählte Mail ist die geöffnete
            const now = selectedItems();
            if (now.length === 1) markOpened(now[0]);
            if (!separate) console.info(TAG, 'Öffnen ohne Auswählen aktiv');
            separate = true;
            return sel;
        }

        // „Auswahl aufheben“: alle Häkchen weg; die zuletzt nur geöffnete Mail wird wieder geöffnet, falls noch da
        function clearSelection() {
            const sel = patchSelection();
            if (!checkedItems().length) return;
            const open = lastOpened && document.querySelector(ITEM + '[data-cid="' + CSS.escape(lastOpened) + '"]');
            if (sel) {
                if (open) {
                    sel.set([lastOpened]);
                    markOpened(open);
                    // Startpunkt für Shift-Bereiche (OX: Klasse „precursor“) auf die geöffnete Mail setzen; set() lässt ihn
                    // sonst auf der zuletzt per Strg angeklickten Mail stehen
                    document.querySelectorAll(ITEM + '.precursor').forEach((li) => li.classList.remove('precursor'));
                    open.classList.add('precursor');
                } else sel.clear();
            } else {
                // ohne Zugriff auf OX' Auswahl: Häkchen einzeln über die (versteckte) Checkbox der Zeile entfernen
                for (const li of checkedItems()) {
                    const mark = li.querySelector('.list-item-checkmark');
                    if (mark) mark.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, view: window }));
                }
            }
            schedule();
        }

        const clearWrap = document.createElement('li');
        clearWrap.className = 'bmo-clear-wrap';
        clearWrap.setAttribute('role', 'presentation');
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'btn btn-toolbar bmo-clear-sel';
        clearBtn.innerHTML = ICONS.square + ICONS.dashSquare + '<span class="bmo-count"></span>';
        const [iconNone, iconSome] = clearBtn.querySelectorAll('svg');
        clearWrap.appendChild(clearBtn);
        clearBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); clearSelection(); });
        clearBtn.addEventListener('mousedown', (e) => e.stopPropagation());
        let clearState = '';
        // Ziel: OX' Aktionsleiste (Löschen, Antworten …), ganz links vor „Löschen“. Im Layout „vertical“ steht sie über dem
        // Lesebereich, sonst über der Liste. OX hält eine zweite, versteckte Instanz (Breite 0): die sichtbare gewinnt.
        // Nur falls es keine Aktionsleiste gibt: Kopfzeile der Liste („Posteingang / 25 Nachrichten“).
        function clearTarget() {
            const visible = (sel) => [...document.querySelectorAll('.io-ox-mail-window ' + sel)].find((u) => u.offsetWidth > 0);
            return visible('.classic-toolbar-container > ul.classic-toolbar') || visible('.list-view-control > ul.toolbar.top') || null;
        }
        function syncClearButton(count) {
            const toolbar = clearTarget();
            if (!toolbar) return;
            if (toolbar.firstElementChild !== clearWrap) toolbar.prepend(clearWrap);
            const state = String(count);
            if (state === clearState) return;
            clearState = state;
            clearBtn.disabled = count === 0;
            clearBtn.title = count ? 'Auswahl aufheben (' + count + (count === 1 ? ' Mail)' : ' Mails)') : 'Keine Mail ausgewählt';
            clearBtn.setAttribute('aria-label', clearBtn.title);
            iconNone.style.display = count ? 'none' : '';
            iconSome.style.display = count ? '' : 'none';
            clearBtn.querySelector('.bmo-count').textContent = count ? String(count) : '';
        }

        // ---------- Häkchen statt Avatar ----------
        const picked = new Set(); // per Avatar ausgewählte cids
        let raf = 0;
        function syncChecks() {
            raf = 0;
            if (SEPARATE) patchSelection();
            const items = document.querySelectorAll(ITEM);
            const selected = [...items].filter((li) => li.classList.contains('selected'));
            let checked = 0;
            items.forEach((li) => {
                const sel = li.classList.contains('selected');
                if (!sel) picked.delete(li.dataset.cid);
                // Mit „Öffnen ≠ Auswählen“ hat jede echte Auswahl ein Häkchen, nur die geöffnete Mail (no-checkbox) nicht
                const want = separate ? sel && !li.classList.contains('no-checkbox')
                    : sel && (selected.length > 1 || picked.has(li.dataset.cid));
                if (want) checked++;
                if (li.classList.contains('bmo-checked') !== want) li.classList.toggle('bmo-checked', want);
                const av = li.querySelector(AVATAR);
                // Die vergrößerte Klickfläche (::before, position: absolute) braucht einen positionierten Avatar,
                // sonst bezieht sie sich auf die ganze Zeile. In manchen Layouts ist der Avatar „static“.
                if (av && !av.dataset.bmoPos) {
                    av.dataset.bmoPos = '1';
                    if (getComputedStyle(av).position === 'static') av.style.position = 'relative';
                }
                if (av && !av.querySelector(':scope > .bmo-check')) {
                    const c = document.createElement('span');
                    c.className = 'bmo-check';
                    c.innerHTML = ICONS.check;
                    av.appendChild(c);
                }
            });
            if (SEPARATE) syncClearButton(checked);
        }
        function schedule() { if (!raf) raf = requestAnimationFrame(syncChecks); }
        if (CHECKS) {
            const own = (n) => n === bar || n === clearWrap || (n.classList && n.classList.contains('bmo-check'));
            new MutationObserver((muts) => {
                // eigene Änderungen (bmo-checked, bmo-check, Hover-Leiste, Button „Auswahl aufheben“) ignorieren
                if (muts.every((m) => bar.contains(m.target) || clearWrap.contains(m.target) ||
                    (m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].every(own)))) return;
                schedule();
            }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
            patchSelection();
            schedule();
        }

        // ---------- Klicks abfangen (Capture-Phase, vor OX' eigenen Handlern) ----------
        function swallow(e) {
            e.stopPropagation(); e.stopImmediatePropagation();
            // Bei pointerdown KEIN preventDefault: sonst unterdrückt der Browser das folgende mousedown/mouseup.
            if (e.type !== 'pointerdown') e.preventDefault();
        }

        ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick'].forEach((type) => {
            document.addEventListener(type, (e) => {
                const t = e.target;
                if (!t.closest) return;

                // 1) Hover-Buttons
                if (HOVER && t.closest('.bmo-actions')) {
                    swallow(e);
                    const btn = t.closest('.bmo-actions button');
                    if (btn && type === 'click' && e.button === 0) {
                        const li = btn.closest(ITEM);
                        if (li && ACTIONS[btn.dataset.bmo]) ACTIONS[btn.dataset.bmo](li, btn);
                    }
                    return;
                }

                // 2) Avatar = Auswahl umschalten
                // OX' Auswahl vor OX' eigenen Handlern ergänzen (falls die Liste neu aufgebaut wurde)
                if (SEPARATE && type === 'pointerdown') patchSelection();

                if (!AVATARS) return;
                const av = t.closest(AVATAR);
                const li = av && av.closest(ITEM);
                if (!li || type === 'mouseup') return;
                swallow(e);
                if (type !== 'mousedown' || e.button !== 0) return;

                if (!li.classList.contains('selected')) picked.add(li.dataset.cid);
                const opts = { bubbles: true, cancelable: true, button: 0, view: window };
                if (e.shiftKey) {
                    li.dispatchEvent(new MouseEvent('mousedown', Object.assign({ shiftKey: true }, opts)));
                    return;
                }
                // Klick auf die (versteckte) Checkbox der Zeile = Mehrfachauswahl umschalten, wie in OX selbst
                const mark = li.querySelector('.list-item-checkmark');
                if (mark) mark.dispatchEvent(new MouseEvent('mousedown', opts));
                else li.dispatchEvent(new MouseEvent('mousedown', Object.assign({ ctrlKey: true, metaKey: true }, opts)));
                schedule();
            }, true);
        });

        console.info(TAG, 'Mail-Erweiterungen aktiv (OX 8), Build ' + CONFIG.build, { avatarSelect: AVATARS, openWithoutSelect: SEPARATE && separate, hoverButtons: HOVER ? BUTTONS : [] });
    }
})();
