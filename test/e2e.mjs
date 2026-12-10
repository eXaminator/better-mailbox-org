// End-to-End-Test: lädt dist/chrome in Chromium und prüft die Erweiterung gegen einen OX-Nachbau.
//   npm run build && npm run test:e2e
// Screenshots landen in test-results/ (oder $E2E_OUT).
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { indexHtml, MODULES } from './mock-ox.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const extDir = resolve(root, 'dist/chrome');
const out = resolve(process.env.E2E_OUT || join(root, 'test-results'));
mkdirSync(out, { recursive: true });
const favicon = readFileSync(join(root, 'icons/icon-32.png'));

// ID einer entpackten Erweiterung = SHA-256 des Pfads, erste 32 Hex-Zeichen auf a–p abgebildet
const extId = [...createHash('sha256').update(extDir).digest('hex').slice(0, 32)]
    .map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');

const profile = join(tmpdir(), 'bmo-e2e-' + process.pid);
const ctx = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 900, height: 420 },
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`]
});

let unread = 3;
await ctx.route('https://app.mailbox.org/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/appsuite\//, '');
    if (path === '' || path === 'index.html') return route.fulfill({ contentType: 'text/html', body: indexHtml(unread, url.searchParams.get('layout') || undefined) });
    if (path === 'themes/default/favicon.ico') return route.fulfill({ contentType: 'image/png', body: favicon });
    if (MODULES[path]) return route.fulfill({ contentType: 'text/javascript', body: MODULES[path] });
    return route.fulfill({ status: 404, body: '' });
});

const results = [];
async function step(name, fn) {
    try { await fn(); results.push({ name, status: 'passed' }); console.log('✓', name); }
    catch (e) { results.push({ name, status: 'failed', message: e.message }); console.log('✗', name, '\n  ', e.message); }
}

async function openMail(layout) {
    const page = await ctx.newPage();
    const logs = [];
    page.on('console', (m) => logs.push(m.text()));
    page.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message));
    // Script wartet 1,5 s nach der Mail-Liste, bevor es die Module lädt
    const ready = page.waitForEvent('console', { predicate: (m) => m.text().includes('Mail-Erweiterungen aktiv'), timeout: 15000 });
    await page.goto('https://app.mailbox.org/appsuite/' + (layout ? '?layout=' + layout : ''));
    await ready.catch(() => {});
    return { page, logs };
}
const row = (page, cid) => page.locator(`li.list-item[data-cid="${cid}"]`);
const barButtons = (page) => page.$$eval('.bmo-actions button:not([hidden])', (bs) => bs.map((b) => b.dataset.bmo));
const calls = (page) => page.evaluate(() => window.__calls);
async function barOffsets(page, cid) {
    await row(page, cid).locator('.list-item-content').hover();
    await page.waitForTimeout(150);
    return page.evaluate((cid) => {
        const li = document.querySelector(`li.list-item[data-cid="${cid}"]`).getBoundingClientRect();
        const bar = document.querySelector('.bmo-actions').getBoundingClientRect();
        return { top: bar.top - li.top, centerDiff: Math.abs((bar.top + bar.height / 2) - (li.top + li.height / 2)), rowHeight: li.height };
    }, cid);
}

// ---------- 1) Standard-Einstellungen ----------
{
    const { page, logs } = await openMail();

    await step('Seiten-Script startet und lädt die OX-Module', async () => {
        assert.ok(logs.some((l) => l.includes('Mail-Erweiterungen aktiv')), logs.join('\n'));
        assert.ok(!logs.some((l) => l.startsWith('PAGEERROR')), logs.join('\n'));
    });

    await step('Favicon zeigt Badge mit der Zahl ungelesener Mails', async () => {
        await page.waitForFunction(() => document.querySelector('link#favicon-ico').href.startsWith('data:image/png'), null, { timeout: 5000 });
    });

    await step('Hover-Leiste zeigt die 4 Standard-Buttons in Reihenfolge', async () => {
        await row(page, 'default0/INBOX.101').hover();
        await page.waitForTimeout(150);
        assert.deepEqual(await barButtons(page), ['archive', 'delete', 'seen', 'favorite']);
        await page.screenshot({ path: join(out, '1-hover-default.png') });
    });

    await step('Kompakte Zeilen: Hover-Leiste ist vertikal zentriert', async () => {
        const o = await barOffsets(page, 'default0/INBOX.101');
        assert.ok(o.centerDiff <= 2, JSON.stringify(o));
        await row(page, 'default0/INBOX.101').hover();
        await page.waitForTimeout(100);
    });

    await step('Archivieren-Button ruft die OX-Aktion für die Zeile auf', async () => {
        await page.click('.bmo-actions button[data-bmo="archive"]');
        const c = await calls(page);
        assert.deepEqual(c.find((x) => x[0] === 'invoke'), ['invoke', 'io.ox/mail/actions/archive', ['default0/INBOX.101']]);
        assert.ok(!c.some((x) => x[0] === 'open'), 'Klick auf den Button darf die Mail nicht öffnen');
    });

    await step('Gelesen-Button markiert die ungelesene Mail als gelesen', async () => {
        await page.click('.bmo-actions button[data-bmo="seen"]');
        assert.ok((await calls(page)).some((x) => x[0] === 'markRead' && x[1][0] === 'default0/INBOX.101'));
    });

    await step('Stern schaltet die Kategorie „Favoriten“ um', async () => {
        await row(page, 'default0/INBOX.102').hover();
        await page.waitForTimeout(150);
        assert.ok(await page.$eval('.bmo-actions button[data-bmo="favorite"]', (b) => b.classList.contains('bmo-on')), 'Stern sollte aktiv sein');
        await page.click('.bmo-actions button[data-bmo="favorite"]');
        await page.waitForTimeout(100);
        const cat = (await calls(page)).find((x) => x[0] === 'categories');
        assert.deepEqual(cat, ['categories', ['default0/INBOX.102'], { add: [], remove: ['$ct_fav'] }]);
    });

    await step('Archivieren ist im Archiv-Ordner ausgeblendet', async () => {
        await row(page, 'default0/Archive.3').hover();
        await page.waitForTimeout(150);
        assert.deepEqual(await barButtons(page), ['delete', 'seen', 'favorite']);
    });

    await step('Klick auf den Avatar wählt die Mail aus (Häkchen), ohne sie zu öffnen', async () => {
        await page.mouse.move(0, 0);
        await row(page, 'default0/INBOX.102').locator('.avatar').click();
        await page.waitForTimeout(100);
        assert.ok(await row(page, 'default0/INBOX.102').evaluate((li) => li.classList.contains('selected') && li.classList.contains('bmo-checked')));
        assert.ok(!(await calls(page)).some((x) => x[0] === 'open'));
        await page.screenshot({ path: join(out, '2-avatar-selected.png') });
    });

    await step('Klickfläche reicht 8 px neben den Avatar', async () => {
        const box = await row(page, 'default0/INBOX.101').locator('.avatar').boundingBox();
        await page.mouse.click(box.x + box.width + 8, box.y + box.height / 2);
        await page.waitForTimeout(100);
        assert.ok(await row(page, 'default0/INBOX.101').evaluate((li) => li.classList.contains('selected')));
    });
    await page.close();
}

// ---------- 1b) Öffnen ohne Auswählen (Standard: an) ----------
{
    const { page, logs } = await openMail();
    const state = (cid) => row(page, cid).evaluate((li) => ({
        selected: li.classList.contains('selected'), open: li.classList.contains('no-checkbox'), checked: li.classList.contains('bmo-checked')
    }));
    const clearBtn = () => page.evaluate(() => {
        const b = document.querySelector('.bmo-clear-sel');
        const tb = document.querySelector('.classic-toolbar-container > ul.classic-toolbar');
        return b && { first: tb.firstElementChild.contains(b), disabled: b.disabled, count: b.querySelector('.bmo-count').textContent, title: b.title };
    });

    await step('Öffnen ohne Auswählen: OX-Auswahl wird ergänzt', async () => {
        assert.ok(logs.some((l) => l.includes('Öffnen ohne Auswählen aktiv')), logs.join('\n'));
    });

    await step('Klick auf eine Mail öffnet sie, ohne Häkchen', async () => {
        await row(page, 'default0/INBOX.101').locator('.list-item-content').click();
        await page.waitForTimeout(100);
        assert.deepEqual(await state('default0/INBOX.101'), { selected: true, open: true, checked: false });
        assert.ok((await calls(page)).some((x) => x[0] === 'open' && x[1] === 'default0/INBOX.101'));
    });

    await step('Button „Auswahl aufheben“ steht ganz links in der Aktionsleiste (vor „Löschen“), ohne Auswahl deaktiviert', async () => {
        const b = await clearBtn();
        assert.ok(b && b.first, JSON.stringify(b));
        assert.equal(b.disabled, true, JSON.stringify(b));
    });

    await step('Strg-Klick wählt nur die angeklickte Mail aus (mit Häkchen), die geöffnete nicht', async () => {
        await row(page, 'default0/INBOX.102').locator('.list-item-content').click({ modifiers: ['Control'] });
        await page.waitForTimeout(100);
        assert.deepEqual(await state('default0/INBOX.101'), { selected: false, open: false, checked: false });
        assert.deepEqual(await state('default0/INBOX.102'), { selected: true, open: false, checked: true });
        const b = await clearBtn();
        assert.equal(b.disabled, false);
        assert.equal(b.count, '1');
        await page.screenshot({ path: join(out, '7-ctrl-select.png') });
    });

    await step('„Auswahl aufheben“ entfernt die Häkchen und öffnet wieder die zuletzt gelesene Mail', async () => {
        await page.click('.bmo-clear-sel');
        await page.waitForTimeout(100);
        assert.deepEqual(await state('default0/INBOX.102'), { selected: false, open: false, checked: false });
        assert.deepEqual(await state('default0/INBOX.101'), { selected: true, open: true, checked: false });
        assert.equal((await clearBtn()).disabled, true);
    });

    await step('Shift-Klick wählt einen Bereich, alle mit Häkchen', async () => {
        await row(page, 'default0/Archive.3').locator('.list-item-content').click({ modifiers: ['Shift'] });
        await page.waitForTimeout(100);
        for (const cid of ['default0/INBOX.101', 'default0/INBOX.102', 'default0/Spam.7', 'default0/Archive.3']) {
            assert.deepEqual(await state(cid), { selected: true, open: false, checked: true }, cid);
        }
        assert.equal((await clearBtn()).count, '4');
        await page.screenshot({ path: join(out, '8-shift-range.png') });
    });

    await step('Klick auf eine Mail hebt die Auswahl auf und öffnet nur diese', async () => {
        await row(page, 'default0/Spam.7').locator('.list-item-content').click();
        await page.waitForTimeout(100);
        assert.deepEqual(await state('default0/Spam.7'), { selected: true, open: true, checked: false });
        assert.equal(await page.locator('li.list-item.selected').count(), 1);
    });

    await step('Avatar-Klick wählt aus, die nur geöffnete Mail fällt aus der Auswahl', async () => {
        await row(page, 'default0/INBOX.101').locator('.avatar').click();
        await page.waitForTimeout(100);
        assert.deepEqual(await state('default0/Spam.7'), { selected: false, open: false, checked: false });
        assert.deepEqual(await state('default0/INBOX.101'), { selected: true, open: false, checked: true });
    });

    await step('Avatar-Klick auf die geöffnete Mail hakt sie an', async () => {
        await row(page, 'default0/INBOX.102').locator('.list-item-content').click();
        await page.waitForTimeout(100);
        await row(page, 'default0/INBOX.102').locator('.avatar').click();
        await page.waitForTimeout(100);
        assert.deepEqual(await state('default0/INBOX.102'), { selected: true, open: false, checked: true });
        assert.equal(await page.locator('li.list-item.selected').count(), 1);
    });
    await page.close();
}

// ---------- 2) Einstellungsseite ----------
{
    const page = await ctx.newPage();
    await page.setViewportSize({ width: 620, height: 1020 });
    await page.goto(`chrome-extension://${extId}/src/options/options.html`);
    await page.waitForSelector('#hover-buttons li');

    await step('Einstellungsseite listet alle 9 Buttons, 4 davon aktiv', async () => {
        assert.equal(await page.locator('#hover-buttons li').count(), 9);
        assert.equal(await page.locator('#hover-buttons input:checked').count(), 4);
        assert.equal(await page.locator('#hover-preview .bar-btn').count(), 4);
    });

    await step('Buttons ab-/anwählen und sortieren wird gespeichert', async () => {
        await page.click('#hover-buttons input[data-button="delete"]');     // Löschen aus
        await page.click('#hover-buttons input[data-button="spam"]');       // Spam an
        await page.click('#hover-buttons input[data-button="reply"]');      // Antworten an
        await page.click('#hover-buttons button[data-button="reply"][data-move="-1"]');
        await page.click('#hover-buttons button[data-button="reply"][data-move="-1"]');
        await page.waitForTimeout(200);
        const stored = await page.evaluate(() => chrome.storage.sync.get('hoverButtons'));
        assert.deepEqual(stored.hoverButtons, ['archive', 'seen', 'reply', 'favorite', 'spam']);
        assert.equal(await page.locator('#hover-preview .bar-btn').count(), 5);
        await page.screenshot({ path: join(out, '3-options.png'), fullPage: true });
    });

    await step('Ohne Stern-Button verschwinden die Stern-Einstellungen', async () => {
        await page.click('#hover-buttons input[data-button="favorite"]');
        assert.equal(await page.locator('#favorite-settings').isVisible(), false);
        await page.click('#hover-buttons input[data-button="favorite"]');
        assert.equal(await page.locator('#favorite-settings').isVisible(), true);
        // Wieder anhaken setzt den Stern ans Ende der aktiven Buttons
        const stored = await page.evaluate(() => chrome.storage.sync.get('hoverButtons'));
        assert.deepEqual(stored.hoverButtons, ['archive', 'seen', 'reply', 'spam', 'favorite']);
    });

    await step('Öffnen ohne Auswählen lässt sich ausschalten', async () => {
        assert.equal(await page.locator('input[name="openWithoutSelect"]').isChecked(), true, 'Standard sollte an sein');
        await page.click('input[name="openWithoutSelect"]');
        await page.waitForTimeout(200);
        const stored = await page.evaluate(() => chrome.storage.sync.get('openWithoutSelect'));
        assert.equal(stored.openWithoutSelect, false);
    });

    await step('Zahl im Tab-Titel lässt sich einschalten', async () => {
        assert.equal(await page.locator('input[name="titleCount"]').isChecked(), false, 'Standard sollte aus sein');
        await page.click('input[name="titleCount"]');
        await page.waitForTimeout(200);
        const stored = await page.evaluate(() => chrome.storage.sync.get('titleCount'));
        assert.equal(stored.titleCount, true);
    });
    await page.close();
}

// ---------- 3) Gewählte Buttons in der Mail-Liste ----------
{
    const { page } = await openMail();
    await step('Mail-Liste übernimmt Auswahl und Reihenfolge aus den Einstellungen', async () => {
        await row(page, 'default0/INBOX.101').hover();
        await page.waitForTimeout(150);
        assert.deepEqual(await barButtons(page), ['archive', 'seen', 'reply', 'spam', 'favorite']);
        await page.screenshot({ path: join(out, '4-hover-custom.png') });
    });

    await step('Ohne „Öffnen ohne Auswählen“: OX-Standard (Strg-Klick nimmt die geöffnete Mail mit), kein Button', async () => {
        await page.mouse.move(0, 0);
        await row(page, 'default0/INBOX.101').locator('.list-item-content').click();
        await row(page, 'default0/INBOX.102').locator('.list-item-content').click({ modifiers: ['Control'] });
        await page.waitForTimeout(100);
        assert.equal(await page.locator('li.list-item.selected').count(), 2);
        assert.equal(await page.locator('li.list-item.no-checkbox').count(), 0);
        assert.equal(await page.locator('.bmo-clear-sel').count(), 0);
    });

    await step('Im Spam-Ordner wird aus „Spam“ „Kein Spam“', async () => {
        await row(page, 'default0/Spam.7').hover();
        await page.waitForTimeout(150);
        assert.equal(await page.$eval('.bmo-actions button[data-bmo="spam"]', (b) => b.title), 'Kein Spam');
        await page.click('.bmo-actions button[data-bmo="spam"]');
        assert.ok((await calls(page)).some((x) => x[0] === 'invoke' && x[1] === 'io.ox/mail/actions/nospam'));
    });

    await step('Antworten ruft die OX-Aktion mit genau einer Mail auf', async () => {
        await row(page, 'default0/INBOX.102').hover();
        await page.waitForTimeout(150);
        await page.click('.bmo-actions button[data-bmo="reply"]');
        assert.ok((await calls(page)).some((x) => x[0] === 'invoke' && x[1] === 'io.ox/mail/actions/reply' && x[2].length === 1));
    });

    await step('Tab-Titel zeigt die Zahl ungelesener Mails und behält sie bei Titelwechseln', async () => {
        await page.waitForFunction(() => document.title === '(3) mailbox.org Mock', null, { timeout: 5000 });
        await page.evaluate(() => { document.title = 'Entwürfe - mailbox.org'; });
        await page.waitForFunction(() => document.title === '(3) Entwürfe - mailbox.org', null, { timeout: 5000 });
    });
    await page.close();
}

// ---------- 4) Layout „vertical“ (schmale Liste, Mail daneben) ----------
{
    const { page } = await openMail('vertical');
    await step('Layout „vertical“: Klick auf den Avatar wählt die Mail aus, ohne sie zu öffnen', async () => {
        await row(page, 'default0/INBOX.102').locator('.avatar').click();
        await page.waitForTimeout(100);
        assert.ok(await row(page, 'default0/INBOX.102').evaluate((li) => li.classList.contains('selected') && li.classList.contains('bmo-checked')));
        assert.ok(!(await calls(page)).some((x) => x[0] === 'open'));
        await page.screenshot({ path: join(out, '5-vertical-avatar.png') });
    });

    await step('Layout „vertical“: Hover-Ring liegt innen auf dem Avatar (kann nicht abgeschnitten werden)', async () => {
        const av = row(page, 'default0/Spam.7').locator('.avatar');
        await av.hover();
        await page.waitForTimeout(200);
        const ring = await av.evaluate((el) => {
            const a = getComputedStyle(el, '::after');
            return { shadow: a.boxShadow, opacity: a.opacity, outer: getComputedStyle(el).boxShadow };
        });
        assert.ok(ring.shadow.includes('inset') && ring.opacity === '1', JSON.stringify(ring));
        assert.equal(ring.outer, 'none', 'kein äußerer Ring am Avatar: ' + JSON.stringify(ring));
    });

    await step('Layout „vertical“: Klickfläche reicht neben den Avatar, nicht über die ganze Zeile', async () => {
        const box = await row(page, 'default0/INBOX.101').locator('.avatar').boundingBox();
        await page.mouse.click(box.x + box.width + 8, box.y + box.height / 2);
        await page.waitForTimeout(100);
        assert.ok(await row(page, 'default0/INBOX.101').evaluate((li) => li.classList.contains('selected')), '8 px neben dem Avatar sollte auswählen');
        await page.mouse.click(box.x + 300, box.y + box.height / 2);
        await page.waitForTimeout(100);
        assert.ok((await calls(page)).some((x) => x[0] === 'open' && x[1] === 'default0/INBOX.101'), 'Klick weiter rechts sollte die Mail öffnen');
    });

    await step('Layout „vertical“: Hover-Leiste sitzt oben rechts und deckt Datum und Infos der 2. Zeile ab', async () => {
        const o = await barOffsets(page, 'default0/INBOX.102');
        assert.ok(o.rowHeight > 50, 'Eintrag sollte mehrzeilig sein: ' + JSON.stringify(o));
        assert.ok(o.top >= 2 && o.top <= 10, 'Leiste sollte oben sitzen: ' + JSON.stringify(o));
        const cover = await page.evaluate(() => {
            const li = document.querySelector('li.list-item[data-cid="default0/INBOX.102"]');
            const rows = li.querySelectorAll('.list-item-row');
            const bar = document.querySelector('.bmo-actions').getBoundingClientRect();
            const r1 = rows[0].getBoundingClientRect(), r2 = rows[1].getBoundingClientRect();
            return { barTop: bar.top, barBottom: bar.bottom, row1Top: r1.top, row2Bottom: r2.bottom };
        });
        assert.ok(cover.barTop <= cover.row1Top && cover.barBottom >= cover.row2Bottom, 'Leiste muss Zeile 1 und 2 abdecken: ' + JSON.stringify(cover));
        await page.screenshot({ path: join(out, '6-vertical-hover.png') });
    });
    await page.close();
}

await ctx.close();
rmSync(profile, { recursive: true, force: true });

const failed = results.filter((r) => r.status === 'failed');
console.log(`\n${results.length - failed.length}/${results.length} bestanden`);
import('node:fs').then(({ writeFileSync }) => writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 2)));
process.exitCode = failed.length ? 1 : 0;
