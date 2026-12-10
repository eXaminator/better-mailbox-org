// End-to-End-Test in Firefox: installiert dist/firefox als temporäres Add-on (WebDriver BiDi)
// und prüft die Kernfunktionen gegen den OX-Nachbau.
//   FIREFOX_BIN=/pfad/zu/firefox npm run test:e2e:firefox
import puppeteer from 'puppeteer-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { indexHtml, MODULES } from './mock-ox.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = resolve(process.env.E2E_OUT || join(root, 'test-results'), 'firefox');
mkdirSync(out, { recursive: true });
const favicon = readFileSync(join(root, 'icons/icon-32.png'));

const browser = await puppeteer.launch({
    browser: 'firefox',
    executablePath: process.env.FIREFOX_BIN,
    headless: true,
    defaultViewport: { width: 900, height: 420 }
});
await browser.installExtension(resolve(root, 'dist/firefox'));

const results = [];
async function step(name, fn) {
    try { await fn(); results.push({ name: '[Firefox] ' + name, status: 'passed' }); console.log('✓', name); }
    catch (e) { results.push({ name: '[Firefox] ' + name, status: 'failed', message: e.message }); console.log('✗', name, '\n  ', e.message); }
}

const page = await browser.newPage();
const logs = [];
page.on('console', (m) => logs.push(m.type() + ' ' + m.text()));
page.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message));
await page.setRequestInterception(true);
page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.hostname !== 'app.mailbox.org') return req.continue();
    const path = url.pathname.replace(/^\/appsuite\//, '');
    if (path === '' || path === 'index.html') return req.respond({ contentType: 'text/html', body: indexHtml(3, url.searchParams.get('layout') || undefined) });
    if (path === 'themes/default/favicon.ico') return req.respond({ contentType: 'image/png', body: favicon });
    if (MODULES[path]) return req.respond({ contentType: 'text/javascript', body: MODULES[path] });
    return req.respond({ status: 404, body: '' });
});

await page.goto('https://app.mailbox.org/appsuite/');
const deadline = Date.now() + 15000;
while (Date.now() < deadline && !logs.some((l) => l.includes('Mail-Erweiterungen aktiv') || l.includes('PAGEERROR'))) {
    await new Promise((r) => setTimeout(r, 250));
}

const row = (cid) => `li.list-item[data-cid="${cid}"]`;
const calls = () => page.evaluate(() => window.__calls);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

await step('Seiten-Script startet und lädt die OX-Module', async () => {
    assert.ok(logs.some((l) => l.includes('Mail-Erweiterungen aktiv')), 'Konsole:\n' + logs.join('\n'));
});

await step('Favicon-Badge wird gesetzt', async () => {
    const ok = await page.waitForFunction(() => document.querySelector('link#favicon-ico').href.startsWith('data:image/png'), { timeout: 5000 }).then(() => true, () => false);
    assert.ok(ok);
});

await step('Hover-Leiste erscheint mit den Standard-Buttons', async () => {
    await page.hover(row('default0/INBOX.101') + ' .list-item-content');
    await pause(200);
    const ids = await page.$$eval('.bmo-actions button:not([hidden])', (bs) => bs.map((b) => b.dataset.bmo));
    await page.screenshot({ path: join(out, '1-hover.png') });
    assert.deepEqual(ids, ['archive', 'delete', 'seen', 'favorite']);
});

await step('Archivieren-Button ruft die OX-Aktion auf, ohne die Mail zu öffnen', async () => {
    await page.click('.bmo-actions button[data-bmo="archive"]');
    await pause(100);
    const c = await calls();
    assert.deepEqual(c.find((x) => x[0] === 'invoke'), ['invoke', 'io.ox/mail/actions/archive', ['default0/INBOX.101']]);
    assert.ok(!c.some((x) => x[0] === 'open'));
});

await step('Klick auf den Avatar wählt die Mail aus (Häkchen)', async () => {
    await page.mouse.move(0, 0);
    await page.click(row('default0/INBOX.102') + ' .avatar');
    await pause(150);
    const ok = await page.$eval(row('default0/INBOX.102'), (li) => li.classList.contains('selected') && li.classList.contains('bmo-checked'));
    await page.screenshot({ path: join(out, '2-avatar.png') });
    assert.ok(ok);
    assert.ok(!(await calls()).some((x) => x[0] === 'open'));
});

await step('Klick öffnet nur; Strg-Klick wählt nur die angeklickte Mail aus; Button hebt die Auswahl auf', async () => {
    await page.click(row('default0/Spam.7') + ' .list-item-content');
    await pause(100);
    const cls = (cid) => page.$eval(row(cid), (li) => [li.classList.contains('selected'), li.classList.contains('no-checkbox'), li.classList.contains('bmo-checked')].join());
    assert.equal(await cls('default0/Spam.7'), 'true,true,false');
    await page.keyboard.down('Control');
    await page.click(row('default0/Archive.3') + ' .list-item-content');
    await page.keyboard.up('Control');
    await pause(150);
    assert.equal(await cls('default0/Spam.7'), 'false,false,false');
    assert.equal(await cls('default0/Archive.3'), 'true,false,true');
    await page.screenshot({ path: join(out, '2b-ctrl-select.png') });
    await page.click('.bmo-clear-sel');
    await pause(150);
    assert.equal(await cls('default0/Archive.3'), 'false,false,false');
    assert.equal(await cls('default0/Spam.7'), 'true,true,false');
});

await step('Layout „vertical“: Klick auf den Avatar wählt die Mail aus', async () => {
    logs.length = 0;
    await page.goto('https://app.mailbox.org/appsuite/?layout=vertical');
    const until = Date.now() + 15000;
    while (Date.now() < until && !logs.some((l) => l.includes('Mail-Erweiterungen aktiv'))) await pause(250);
    await page.click(row('default0/INBOX.102') + ' .avatar');
    await pause(150);
    const ok = await page.$eval(row('default0/INBOX.102'), (li) => li.classList.contains('selected') && li.classList.contains('bmo-checked'));
    await page.screenshot({ path: join(out, '3-vertical-avatar.png') });
    assert.ok(ok);
    assert.ok(!(await calls()).some((x) => x[0] === 'open'));
});

writeFileSync(join(out, 'console.log'), logs.join('\n'));
await browser.close();

const failed = results.filter((r) => r.status === 'failed');
console.log(`\n${results.length - failed.length}/${results.length} bestanden`);
writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 2));
process.exitCode = failed.length ? 1 : 0;
