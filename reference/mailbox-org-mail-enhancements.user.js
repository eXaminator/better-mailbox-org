// ==UserScript==
// @name         mailbox.org – Avatar-Auswahl & Hover-Aktionen
// @namespace    homelab.weingaertner
// @version      2.5.0
// @description  Klick auf den Avatar wählt die Mail aus (Häkchen statt Bild); Hover-Buttons Archivieren / Löschen / Ungelesen / Favoriten in jeder Zeile.
// @match        https://app.mailbox.org/appsuite/*
// @match        https://office.mailbox.org/appsuite/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

/*
 * Für OX App Suite 8 (app.mailbox.org, Stand 2026-11).
 * OX 8 besteht aus ES-Modulen ohne globales require(). Das Script hängt deshalb ein <script type="module"> in die Seite
 * und lädt darüber OX' eigene Module (gleiche URL = gleiche Instanz wie in der App):
 *   /appsuite/io.ox/mail/api.js, io.ox/mail/util.js, io.ox/core/extensions.js,
 *   io.ox/backbone/views/actions/util.js, io.ox/mail/actions/categories.js
 * Löschen/Archivieren laufen über dieselben Actions wie die Toolbar (Rückfragen, Konversationen, Papierkorb-Logik).
 */
(function () {
    'use strict';

    function pageMain() {
        // ---------- Einstellungen ----------
        const CONFIG = {
            // 'category' = Kategorie umschalten (Name/ID unten), 'color' = Farbmarkierung umschalten
            favoriteMode: 'category',
            favoriteCategoryName: 'Favoriten',
            favoriteCategoryIdFallback: '$ct_user_mwzktoyp', // ID der Kategorie "Favoriten" (aus dem Seiten-HTML)
            favoriteColor: '10'                              // nur bei 'color': 1=Rot, 7=Orange, 10=Gelb …
        };

        const BASE = '/appsuite/';
        const LIST = '.io-ox-mail-window ul.list-view.mail-item';
        const ITEM = LIST + ' > li.list-item.selectable';
        const AVATAR = '.list-item-column.column-1 .avatar';

        // Bootstrap-Icons (wie im OX-8-UI)
        const svg = (d) => '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true">' + d + '</svg>';
        const ICONS = {
            archive: svg('<path d="M0 2a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1v7.5a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 1 12.5V5a1 1 0 0 1-1-1zm2 3v7.5A1.5 1.5 0 0 0 3.5 14h9a1.5 1.5 0 0 0 1.5-1.5V5zm13-3H1v2h14zM5 7.5a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 0 1h-5a.5.5 0 0 1-.5-.5"/>'),
            trash: svg('<path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0z"/><path d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1zM4.118 4 4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4zM2.5 3h11V2h-11z"/>'),
            envelope: svg('<path d="M0 4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2zm2-1a1 1 0 0 0-1 1v.217l7 4.2 7-4.2V4a1 1 0 0 0-1-1zm13 2.383-4.708 2.825L15 11.105zm-.034 6.876-5.64-3.471L8 9.583l-1.326-.795-5.64 3.47A1 1 0 0 0 2 13h12a1 1 0 0 0 .966-.741M1 11.105l4.708-2.897L1 5.383z"/>'),
            envelopeOpen: svg('<path d="M8.47 1.318a1 1 0 0 0-.94 0l-6 3.2A1 1 0 0 0 1 5.4v.817l5.75 3.45L8 8.917l1.25.75L15 6.217V5.4a1 1 0 0 0-.53-.882zM15 7.383l-4.778 2.867L15 13.117zm-.035 6.88L8 10.082l-6.965 4.18A1 1 0 0 0 2 15h12a1 1 0 0 0 .965-.738ZM1 13.116l4.778-2.867L1 7.383v5.734ZM7.059.435a2 2 0 0 1 1.882 0l6 3.2A2 2 0 0 1 16 5.4V14a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V5.4a2 2 0 0 1 1.059-1.765z"/>'),
            star: svg('<path d="M2.866 14.85c-.078.444.36.791.746.593l4.39-2.256 4.389 2.256c.386.198.824-.149.746-.592l-.83-4.73 3.522-3.356c.33-.314.16-.888-.282-.95l-4.898-.696L8.465.792a.513.513 0 0 0-.927 0L5.354 5.12l-4.898.696c-.441.062-.612.636-.283.95l3.523 3.356-.83 4.73zm4.905-2.767-3.686 1.894.694-3.957a.56.56 0 0 0-.163-.505L1.71 6.745l4.052-.576a.53.53 0 0 0 .393-.288L8 2.223l1.847 3.658a.53.53 0 0 0 .393.288l4.052.575-2.906 2.77a.56.56 0 0 0-.163.506l.694 3.957-3.686-1.894a.5.5 0 0 0-.461 0z"/>'),
            starFill: svg('<path d="M3.612 15.443c-.386.198-.824-.149-.746-.592l.83-4.73L.173 6.765c-.329-.314-.158-.888.283-.95l4.898-.696L7.538.792c.197-.39.73-.39.927 0l2.184 4.327 4.898.696c.441.062.612.636.282.95l-3.522 3.356.83 4.73c.078.443-.36.79-.746.592L8 13.187l-4.389 2.256z"/>'),
            check: svg('<path d="M12.736 3.97a.733.733 0 0 1 1.047 0c.286.289.29.756.01 1.05L7.88 12.01a.733.733 0 0 1-1.065.02L3.217 8.384a.757.757 0 0 1 0-1.06.733.733 0 0 1 1.047 0l3.052 3.093 5.4-6.425z"/>')
        };

        // ---------- CSS ----------
        const style = document.createElement('style');
        style.id = 'oxp-style';
        style.textContent = `
${ITEM} ${AVATAR} { cursor: pointer; transition: box-shadow .1s; }
/* größere, unsichtbare Klickfläche um den Avatar (füllt die Zeilenhöhe; links Platz für den Ungelesen-Punkt) */
${ITEM} ${AVATAR}::before { content: ""; position: absolute; top: -10px; bottom: -10px; left: -10px; right: -10px; z-index: 1; cursor: pointer; }
${ITEM} ${AVATAR}:hover { box-shadow: 0 0 0 2px var(--accent, #5e6da1); }
${ITEM}.oxp-checked ${AVATAR} {
    background: #fff !important;
    color: rgb(91, 104, 154) !important;
    box-shadow: 0 0 0 1px rgba(0,0,0,.15);
    display: flex; align-items: center; justify-content: center;
}
${ITEM}.oxp-checked ${AVATAR} > :not(.oxp-check) { display: none !important; }
${AVATAR} > .oxp-check { display: none; }
${ITEM}.oxp-checked ${AVATAR} > .oxp-check { display: flex; width: 16px; height: 16px; }
${AVATAR} > .oxp-check svg { width: 16px; height: 16px; }

${ITEM} { position: relative; }
.oxp-actions {
    position: absolute; right: 8px; top: 50%; transform: translateY(-50%);
    z-index: 5; display: none; gap: 2px; padding: 2px;
    border-radius: 6px; box-shadow: 0 1px 4px rgba(0,0,0,.25);
    background: var(--background, #fff); border: 1px solid rgba(128,128,128,.25);
    color: var(--text, #212529) !important;
}
${ITEM}:hover > .oxp-actions { display: flex; }
.oxp-actions button {
    all: unset; box-sizing: border-box; width: 28px; height: 28px;
    display: flex; align-items: center; justify-content: center;
    border-radius: 4px; cursor: pointer; color: var(--text, #212529) !important; opacity: .75;
}
.oxp-actions button:hover { opacity: 1; background: rgba(128,128,128,.25); }
.oxp-actions button.oxp-on { color: #e0a800 !important; opacity: 1; }
`;
        document.head.appendChild(style);

        // ---------- Start ----------
        // WICHTIG: OX-Module erst laden, wenn OX fertig gebootet hat (Mail-Liste sichtbar).
        // Ein import() während des Boots (z. B. direkt nach dem Login-Redirect) stört die Initialisierung
        // (pinia-Store noch nicht da) und OX leitet dann zurück zur Anmeldung.
        // OX 8 setzt kein globales window.ox mehr; "ox" kommt aus dem Modul io.ox/core/desktop.js.
        console.info('[oxp] Script geladen, warte auf fertig geladene Mail-Liste …');
        function whenMailListReady() {
            return new Promise((resolve) => {
                const ready = () => document.querySelector(ITEM) && !document.querySelector('#background-loader.busy:not([style*="none"])');
                if (ready()) return resolve();
                const t = setInterval(() => { if (ready()) { clearInterval(t); resolve(); } }, 500);
            });
        }
        whenMailListReady()
            .then(() => new Promise((r) => setTimeout(r, 1500))) // OX nach dem ersten Rendern noch kurz in Ruhe lassen
            .then(() => {
                console.info('[oxp] Mail-Liste da, lade OX-Module …');
                return Promise.all([
                    import(BASE + 'io.ox/mail/api.js'),
                    import(BASE + 'io.ox/mail/util.js'),
                    import(BASE + 'io.ox/core/extensions.js'),
                    import(BASE + 'io.ox/backbone/views/actions/util.js'),
                    import(BASE + 'io.ox/core/desktop.js').catch((e) => { console.warn('[oxp] desktop.js', e); return {}; })
                ]);
            })
            .then(([apiMod, utilMod, extMod, actMod, deskMod]) => {
                // categories.js erst beim ersten Klick auf den Stern laden (siehe loadCategories)
                const loadCategories = () => import(BASE + 'io.ox/mail/actions/categories.js');
                init(apiMod.default, utilMod, extMod.default, actMod, deskMod.ox || window.ox, loadCategories);
            })
            .catch((e) => console.error('[oxp] Start fehlgeschlagen', e));

        function init(api, util, ext, actions, ox, categories) {
            const notify = (msg) => { console.warn('[oxp] ' + msg); };

            function mailApp() {
                try {
                    const cur = ox && ox.ui && ox.ui.App && ox.ui.App.getCurrentApp();
                    return cur && cur.get && cur.get('name') === 'io.ox/mail' ? cur : null;
                } catch (e) { return null; }
            }

            // Mails einer Zeile (bei Konversationen alle Mails, wie die Toolbar)
            function resolve(li) {
                const cid = li.getAttribute('data-cid');
                if (!cid) return [];
                const app = mailApp();
                const threaded = app && app.isThreaded ? app.isThreaded() : true;
                let list = api.resolve([cid], threaded) || [];
                if (!list.length) list = api.resolve([cid], !threaded) || [];
                return list;
            }

            function invoke(ref, li) {
                const list = resolve(li);
                if (!list.length) return notify('Keine Daten für ' + li.dataset.cid);
                const app = mailApp();
                const baton = ext.Baton({ data: list, app, folder_id: app && app.folder ? app.folder.get() : list[0].folder_id });
                Promise.resolve(actions.invoke(ref, baton)).then((ok) => { if (ok === false) notify(ref + ' nicht möglich'); });
            }

            function favoriteId() {
                const badge = [...document.querySelectorAll('.cd-badge[data-id]')]
                    .find((b) => b.textContent.trim() === CONFIG.favoriteCategoryName);
                return badge ? badge.dataset.id : CONFIG.favoriteCategoryIdFallback;
            }

            function isFavorite(list) {
                if (CONFIG.favoriteMode === 'color') return list.some((m) => String(m.color_label || 0) === CONFIG.favoriteColor);
                const id = favoriteId();
                return list.some((m) => (m.user || []).includes(id));
            }

            const ACTIONS = {
                archive: (li) => invoke('io.ox/mail/actions/archive', li),
                delete: (li) => invoke('io.ox/mail/actions/delete', li),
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
                        api.changeColor(list, on ? '0' : CONFIG.favoriteColor);
                    } else {
                        const id = favoriteId();
                        categories().then((mod) => {
                            if (!mod || !mod.onChange) return notify('Kategorien-Modul nicht gefunden');
                            mod.onChange(list, on ? { add: [], remove: [id] } : { add: [id], remove: [] });
                        }).catch((e) => notify('Kategorien-Modul: ' + e.message));
                    }
                }
            };

            // ---------- Hover-Leiste (ein Element, wandert in die Zeile unter der Maus) ----------
            const bar = document.createElement('div');
            bar.className = 'oxp-actions';
            bar.innerHTML =
                '<button type="button" data-oxp="archive" title="Archivieren">' + ICONS.archive + '</button>' +
                '<button type="button" data-oxp="delete" title="Löschen">' + ICONS.trash + '</button>' +
                '<button type="button" data-oxp="seen" title="Als ungelesen markieren"></button>' +
                '<button type="button" data-oxp="favorite" title="' + CONFIG.favoriteCategoryName + '"></button>';
            const seenBtn = bar.querySelector('[data-oxp="seen"]');
            const favBtn = bar.querySelector('[data-oxp="favorite"]');
            function updateBar(li) {
                const list = resolve(li);
                const unseen = list.some(util.isUnseen);
                seenBtn.title = unseen ? 'Als gelesen markieren' : 'Als ungelesen markieren';
                seenBtn.innerHTML = unseen ? ICONS.envelopeOpen : ICONS.envelope;
                const fav = isFavorite(list);
                favBtn.title = (fav ? 'Entfernen aus: ' : 'Hinzufügen zu: ') + CONFIG.favoriteCategoryName;
                favBtn.innerHTML = fav ? ICONS.starFill : ICONS.star;
                favBtn.classList.toggle('oxp-on', fav);
            }

            document.addEventListener('mouseover', (e) => {
                const li = e.target.closest && e.target.closest(ITEM);
                if (!li || bar.parentElement === li) return;
                li.appendChild(bar);
                updateBar(li);
            }, true);

            // ---------- Häkchen statt Avatar ----------
            const picked = new Set(); // per Avatar ausgewählte cids
            let raf = 0;
            function syncChecks() {
                raf = 0;
                const items = document.querySelectorAll(ITEM);
                const selected = [...items].filter((li) => li.classList.contains('selected'));
                items.forEach((li) => {
                    const sel = li.classList.contains('selected');
                    if (!sel) picked.delete(li.dataset.cid);
                    const want = sel && (selected.length > 1 || picked.has(li.dataset.cid));
                    if (li.classList.contains('oxp-checked') !== want) li.classList.toggle('oxp-checked', want);
                    const av = li.querySelector(AVATAR);
                    if (av && !av.querySelector(':scope > .oxp-check')) {
                        const c = document.createElement('span');
                        c.className = 'oxp-check';
                        c.innerHTML = ICONS.check;
                        av.appendChild(c);
                    }
                });
            }
            const schedule = () => { if (!raf) raf = requestAnimationFrame(syncChecks); };
            new MutationObserver((muts) => {
                // eigene Änderungen (oxp-checked, oxp-check, Hover-Leiste) ignorieren
                if (muts.every((m) => m.target === bar || bar.contains(m.target) ||
                    (m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].every((n) => n === bar || (n.classList && n.classList.contains('oxp-check')))))) return;
                schedule();
            }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
            schedule();

            // ---------- Klicks abfangen (Capture-Phase, vor OX' eigenen Handlern) ----------
            function swallow(e) {
                e.stopPropagation(); e.stopImmediatePropagation();
                // Bei pointerdown KEIN preventDefault: sonst unterdrückt der Browser das folgende mousedown/mouseup.
                if (e.type !== "pointerdown") e.preventDefault();
            }

            ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick'].forEach((type) => {
                document.addEventListener(type, (e) => {
                    const t = e.target;
                    if (!t.closest) return;

                    // 1) Hover-Buttons
                    if (t.closest('.oxp-actions')) {
                        swallow(e);
                        const btn = t.closest('.oxp-actions button');
                        if (btn && type === 'click' && e.button === 0) {
                            const li = btn.closest(ITEM);
                            if (li && ACTIONS[btn.dataset.oxp]) ACTIONS[btn.dataset.oxp](li);
                        }
                        return;
                    }

                    // 2) Avatar = Auswahl umschalten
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

            console.info('[oxp] mailbox.org-Erweiterungen aktiv (OX 8)');
        }
    }

    // In den Seitenkontext einschleusen (nötig für import() der OX-Module)
    const s = document.createElement('script');
    s.type = 'module';
    s.textContent = '(' + pageMain.toString() + ')();';
    (document.head || document.documentElement).appendChild(s);
})();
