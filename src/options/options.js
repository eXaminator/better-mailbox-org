'use strict';

const form = document.getElementById('settings');
const statusEl = document.getElementById('status');
const pickerEl = document.getElementById('hover-buttons');
const previewEl = document.getElementById('hover-preview');
const favoriteFieldset = document.getElementById('favorite-settings');
const CATALOG = new Map(BMO_HOVER_BUTTONS.map((b) => [b.id, b]));
let statusTimer = 0;

// Reihenfolge in der Liste: erst die aktiven Buttons (gespeicherte Reihenfolge), dann die übrigen
let order = [];
let enabled = new Set();

function svgEl(name) {
    // Icons sind feste Strings aus src/shared/icons.js
    const tpl = document.createElement('template');
    tpl.innerHTML = BMO_svg(name);
    return tpl.content.firstChild;
}

function iconFor(id) {
    return CATALOG.get(id).icon;
}

function setButtons(active) {
    enabled = new Set(active);
    order = [...active, ...BMO_HOVER_BUTTONS.map((b) => b.id).filter((id) => !enabled.has(id))];
}

function renderPicker() {
    pickerEl.replaceChildren(...order.map((id, i) => {
        const b = CATALOG.get(id);
        const li = document.createElement('li');
        li.className = 'pick' + (enabled.has(id) ? '' : ' off');

        const label = document.createElement('label');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = enabled.has(id);
        cb.dataset.button = id;
        const icon = document.createElement('span');
        icon.className = 'pick-icon';
        icon.append(svgEl(b.icon));
        label.append(cb, icon, document.createTextNode(b.label));

        const moves = document.createElement('span');
        moves.className = 'moves';
        for (const [dir, text, title] of [[-1, '↑', 'Nach oben'], [1, '↓', 'Nach unten']]) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = text;
            btn.title = title;
            btn.dataset.move = String(dir);
            btn.dataset.button = id;
            const target = i + dir;
            btn.disabled = target < 0 || target >= order.length;
            moves.append(btn);
        }
        li.append(label, moves);
        return li;
    }));
    renderPreview();
}

function renderPreview() {
    const active = order.filter((id) => enabled.has(id));
    previewEl.replaceChildren(...active.map((id) => {
        const s = document.createElement('span');
        s.className = 'bar-btn';
        s.title = CATALOG.get(id).label;
        s.append(svgEl(iconFor(id)));
        return s;
    }));
    previewEl.classList.toggle('empty', active.length === 0);
    if (!active.length) previewEl.textContent = 'keine Buttons';
    favoriteFieldset.hidden = !enabled.has('favorite');
}

async function saveButtons() {
    await chrome.storage.sync.set({ hoverButtons: order.filter((id) => enabled.has(id)) });
    flash('Gespeichert');
}

pickerEl.addEventListener('change', (e) => {
    const id = e.target.dataset.button;
    if (!id) return;
    if (e.target.checked) enabled.add(id); else enabled.delete(id);
    // Der Button landet an der Grenze zwischen aktiver und inaktiver Gruppe:
    // neu aktiviert = letzter aktiver, deaktiviert = erster inaktiver
    const active = order.filter((x) => enabled.has(x) && x !== id);
    const inactive = order.filter((x) => !enabled.has(x) && x !== id);
    order = [...active, id, ...inactive];
    renderPicker();
    refreshVisibility();
    pickerEl.querySelector(`input[data-button="${id}"]`)?.focus();
    saveButtons();
});

pickerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-move]');
    if (!btn) return;
    const i = order.indexOf(btn.dataset.button);
    const j = i + Number(btn.dataset.move);
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    renderPicker();
    refreshVisibility();
    pickerEl.querySelector(`button[data-button="${btn.dataset.button}"][data-move="${btn.dataset.move}"]`)?.focus();
    saveButtons();
});

// ---------- einfache Felder (Checkboxen, Selects, Text, Farben) ----------
function fields() {
    return [...form.elements].filter((el) => el.name && el.name in BMO_DEFAULTS);
}

function fill(values) {
    for (const el of fields()) {
        if (el.type === 'checkbox') el.checked = !!values[el.name];
        else el.value = values[el.name];
    }
    setButtons(values.hoverButtons);
    renderPicker();
    refreshVisibility();
}

function read(el) {
    return el.type === 'checkbox' ? el.checked : el.value.trim();
}

// Unterpunkte ausgrauen, wenn die übergeordnete Option aus ist; Mode-abhängige Blöcke ein-/ausblenden
function refreshVisibility() {
    for (const block of form.querySelectorAll('[data-depends]')) {
        const on = form.elements[block.dataset.depends].checked;
        block.classList.toggle('disabled', !on);
        block.querySelectorAll('input, select, button').forEach((el) => { el.disabled = !on; });
    }
    // verschachtelte Blöcke: was in einem ausgegrauten Block liegt, bleibt aus
    for (const block of form.querySelectorAll('.disabled')) {
        block.querySelectorAll('input, select, button').forEach((el) => { el.disabled = true; });
    }
    // Pfeile am Listenrand bleiben aus
    if (form.elements.hoverActions.checked) {
        pickerEl.querySelectorAll('button[data-move]').forEach((b) => {
            const i = order.indexOf(b.dataset.button) + Number(b.dataset.move);
            b.disabled = i < 0 || i >= order.length;
        });
    }
    for (const block of form.querySelectorAll('[data-show]')) {
        const [name, value] = block.dataset.show.split('=');
        block.hidden = form.elements[name].value !== value;
    }
}

function flash(text) {
    statusEl.textContent = text;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { statusEl.textContent = ''; }, 1800);
}

form.addEventListener('change', async (e) => {
    const el = e.target;
    if (!el.name || !(el.name in BMO_DEFAULTS)) return;
    await chrome.storage.sync.set({ [el.name]: read(el) });
    refreshVisibility();
    flash('Gespeichert');
});

document.getElementById('reset').addEventListener('click', async () => {
    await chrome.storage.sync.clear();
    fill(BMO_DEFAULTS);
    flash('Standard wiederhergestellt');
});

BMO_loadSettings().then(fill);
