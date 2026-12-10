// Nachbau der Teile von OX App Suite 8, die die Erweiterung benutzt (DOM + ES-Module).
// Wird per Playwright-Routing unter https://app.mailbox.org/appsuite/ ausgeliefert.

export const MAILS = [
    { cid: 'default0/INBOX.101', folder_id: 'default0/INBOX', subject: 'Rechnung November', from: 'Shop', flags: 0, user: [] },
    { cid: 'default0/INBOX.102', folder_id: 'default0/INBOX', subject: 'Treffen am Freitag', from: 'Anna', flags: 32, user: ['$ct_fav'] },
    { cid: 'default0/Spam.7', folder_id: 'default0/Spam', subject: 'Gewinnspiel!!!', from: 'Spammer', flags: 0, user: [] },
    { cid: 'default0/Archive.3', folder_id: 'default0/Archive', subject: 'Alte Mail', from: 'Bob', flags: 32, user: [] }
];

// layout: „horizontal“ = kompakte Zeilen mit Spalten (Avatar in .column-1),
//         „vertical“  = schmale Liste neben der Mail (Avatar direkt im Inhalt, nicht positioniert) – wie OX 8
export function indexHtml(unread, layout = 'horizontal') {
    const avatarStyle = 'width:24px;height:24px;border-radius:50%;background:#8a9;color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px';
    // Aufbau wie OX 8 (io.ox/mail/listview/item/default): Avatar, dann .list-item-row 1 (Absender, Datum),
    // 2 (Betreff + rechts Büroklammer/Antwortzahl), 3 (Vorschau)
    const icon = (txt) => `<span style="font-size:11px;color:#666;border:1px solid #ccc;border-radius:8px;padding:0 5px">${txt}</span>`;
    const rows = layout === 'vertical' ? MAILS.map((m) => `
        <li class="list-item selectable${m.flags & 32 ? '' : ' unread'}" data-cid="${m.cid}" tabindex="-1">
            <div class="list-item-checkmark"></div>
            <div class="list-item-content" style="display:flex;align-items:flex-start;gap:10px;padding:8px 0;flex:1">
                <div class="avatar initials" style="${avatarStyle}">${m.from[0]}</div>
                <div style="flex:1">
                    <div class="list-item-row" style="display:flex;justify-content:space-between"><b>${m.from}</b><time>12:34</time></div>
                    <div class="list-item-row" style="display:flex;justify-content:space-between"><span>${m.subject}</span><span style="display:flex;gap:4px">${icon('📎')}${icon('3')}</span></div>
                    <div class="list-item-row" style="color:#888">Vorschau der Nachricht …</div>
                </div>
            </div>
        </li>`).join('') : MAILS.map((m) => `
        <li class="list-item small selectable${m.flags & 32 ? '' : ' unread'}" data-cid="${m.cid}" tabindex="-1">
            <div class="list-item-checkmark"></div>
            <div class="list-item-column column-1"><div class="avatar initials" style="position:relative;width:24px;height:24px;border-radius:50%;background:#8a9;color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px">${m.from[0]}</div></div>
            <div class="list-item-content"><b>${m.from}</b> · ${m.subject}</div>
            <time style="position:absolute;right:12px;top:14px">12:34</time>
        </li>`).join('');
    return `<!doctype html><html><head><meta charset="utf-8"><title>mailbox.org Mock</title>
<link id="favicon-ico" rel="icon" href="/appsuite/themes/default/favicon.ico">
<style>
  :root { --background: #fff; --text: #212529; --accent: #5e6da1; }
  body { font: 14px system-ui; margin: 0; display: flex; }
  .folder-tree { width: 180px; padding: 8px; }
  .folder-tree li { list-style: none; display: flex; justify-content: space-between; }
  .io-ox-mail-window { flex: 1; }
  ul.list-view { list-style: none; margin: 0; padding: 0; width: 520px; }
  li.list-item { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 12px; border-bottom: 1px solid #eee; }
  li.list-item.selected { background: #5e6da1; color: #fff; }
  .list-item-checkmark { display: none; }
</style></head><body>
<ul class="folder-tree"><li data-id="default0/INBOX">Posteingang <div class="folder-counter">${unread || ''}</div></li></ul>
<span class="cd-badge" data-id="$ct_fav" hidden>Favoriten</span>
<div class="io-ox-mail-window"><div class="classic-toolbar-container"><ul class="classic-toolbar" role="toolbar" style="display:flex;align-items:center;gap:4px;margin:0;padding:4px 12px;list-style:none;min-height:32px"><li role="presentation"><button type="button" class="btn btn-toolbar" data-action="io.ox/mail/actions/delete">🗑</button></li></ul></div><div class="list-view-control">
  <ul class="toolbar generic-toolbar top" role="toolbar" style="display:flex;align-items:center;gap:8px;margin:0;padding:4px 12px;list-style:none;border-bottom:1px solid #ddd"><li><b>Posteingang</b></li></ul>
  <ul class="list-view mail-item">${rows}</ul>
</div></div>
<script>
  window.__calls = [];
  // Auswahl wie OX 8 im Standardmodus (io.ox/core/tk/list-selection: onClick, pick, pickSingle, pickMultiple, pickRange, set):
  // mousedown ohne Taste auf eine nicht ausgewählte Zeile = nur diese auswählen und öffnen,
  // Strg/Cmd oder Checkbox = umschalten (Zeilen mit „no-checkbox“ fallen dabei aus der Auswahl), Shift = Bereich
  const items = () => [...document.querySelectorAll('ul.list-view li.selectable')];
  const sel = window.__sel = {
    view: { el: document.querySelector('ul.list-view') },
    get() { return items().filter((li) => li.classList.contains('selected')).map((li) => li.dataset.cid); },
    check(li) { li.classList.add('selected'); },
    uncheck(li) { li.classList.remove('selected', 'no-checkbox'); },
    resetCheckmark() { items().forEach((li) => li.classList.remove('selected', 'no-checkbox')); },
    isMultiple(e) { return e.ctrlKey || e.metaKey || !!e.target.closest('.list-item-checkmark'); },
    pickSingle(li) { this.check(li); },
    pickMultiple(li) {
      if (li.classList.contains('selected') && li.classList.contains('no-checkbox')) { li.classList.remove('no-checkbox'); return; }
      items().filter((x) => x.classList.contains('no-checkbox')).forEach((x) => x.classList.remove('selected', 'no-checkbox'));
      li.classList.contains('selected') ? this.uncheck(li) : this.check(li);
    },
    pickRange(li) {
      // Startpunkt wie in OX: die Zeile mit der Klasse „precursor“
      const all = items(), a = all.indexOf(document.querySelector('ul.list-view li.precursor') || li), b = all.indexOf(li);
      all.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => { x.classList.remove('no-checkbox'); this.check(x); });
    },
    pick(li, e) {
      if (e.shiftKey) return this.pickRange(li);
      items().forEach((x) => x.classList.remove('precursor'));
      li.classList.add('precursor');
      this.isMultiple(e) ? this.pickMultiple(li) : this.pickSingle(li);
    },
    set(cids) { this.resetCheckmark(); items().filter((li) => cids.includes(li.dataset.cid)).forEach((li) => this.check(li)); window.__calls.push(['set', cids]); },
    clear() { this.resetCheckmark(); window.__calls.push(['clear']); },
    onClick(e, li) {
      const multiple = this.isMultiple(e);
      if ((e.type === 'mousedown' && !multiple && li.classList.contains('selected')) || (e.type === 'click' && multiple)) return;
      if (!multiple) this.resetCheckmark();
      this.pick(li, e);
      // „open“ = einfacher Klick auf die Zeile (OX zeigt die Mail im Lesebereich)
      if (!multiple && !e.shiftKey) window.__calls.push(['open', li.dataset.cid]);
    }
  };
  for (const type of ['mousedown', 'click']) {
    document.addEventListener(type, (e) => {
      const li = e.target.closest('li.list-item.selectable');
      if (li && e.button === 0) sel.onClick(e, li);
    });
  }
</script>
</body></html>`;
}

export const MODULES = {
    'io.ox/mail/api.js': `
const MAILS = ${JSON.stringify(MAILS)};
const log = (...a) => window.__calls.push(a);
export default {
    resolve(cids) { return cids.map((cid) => MAILS.find((m) => m.cid === cid)).filter(Boolean); },
    markRead(list) { log('markRead', list.map((m) => m.cid)); },
    markUnread(list) { log('markUnread', list.map((m) => m.cid)); },
    changeColor(list, color) { log('changeColor', list.map((m) => m.cid), color); }
};`,
    'io.ox/mail/util.js': 'export const isUnseen = (m) => !(m.flags & 32);',
    'io.ox/core/extensions.js': 'export default { Baton: (o) => o };',
    'io.ox/backbone/views/actions/util.js': `
const RULES = {
    'io.ox/mail/actions/archive': (m) => m.folder_id !== 'default0/Archive',
    'io.ox/mail/actions/spam': (m) => m.folder_id !== 'default0/Spam',
    'io.ox/mail/actions/nospam': (m) => m.folder_id === 'default0/Spam'
};
const ok = (ref, baton) => baton.data.every((m) => (RULES[ref] || (() => true))(m));
export function invoke(ref, baton) { window.__calls.push(['invoke', ref, baton.data.map((m) => m.cid)]); return Promise.resolve(ok(ref, baton)); }
export function checkAction(ref, baton) { return ok(ref, baton) ? Promise.resolve(baton) : Promise.reject(); }`,
    'io.ox/core/desktop.js': `
export const ox = { ui: { App: { getCurrentApp: () => ({ get: () => 'io.ox/mail', isThreaded: () => false, folder: { get: () => 'default0/INBOX' }, listView: { selection: window.__sel } }) } } };`,
    'io.ox/mail/actions/categories.js': `
export function onChange(list, change) { window.__calls.push(['categories', list.map((m) => m.cid), change]); }`
};
