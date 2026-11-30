// Chrome Web Store (API v2, Service-Account): ZIP hochladen und zur Veröffentlichung einreichen.
//
//   node scripts/cws-publish.mjs <pfad/zur/extension.zip>   hochladen + einreichen
//   node scripts/cws-publish.mjs --status                   nur Status anzeigen (prüft auch die Zugangsdaten)
//
// Umgebungsvariablen: CWS_PUBLISHER_ID, CWS_EXTENSION_ID, CWS_SERVICE_ACCOUNT_KEY (Inhalt der JSON-Schlüsseldatei)
// Doku: https://developer.chrome.com/docs/webstore/using-api
//       https://developer.chrome.com/docs/webstore/service-accounts
import { readFileSync } from 'node:fs';
import { createSign } from 'node:crypto';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';
const API = 'https://chromewebstore.googleapis.com';

const fail = (msg) => { console.error(`::error::${msg}`); process.exit(1); };
const { CWS_PUBLISHER_ID: publisher, CWS_EXTENSION_ID: item, CWS_SERVICE_ACCOUNT_KEY: rawKey } = process.env;
if (!publisher || !item || !rawKey) fail('CWS_PUBLISHER_ID, CWS_EXTENSION_ID und CWS_SERVICE_ACCOUNT_KEY müssen gesetzt sein');

let key;
try { key = JSON.parse(rawKey); } catch { fail('CWS_SERVICE_ACCOUNT_KEY ist kein gültiges JSON (kompletten Inhalt der Schlüsseldatei eintragen)'); }
if (!key.client_email || !key.private_key) fail('CWS_SERVICE_ACCOUNT_KEY enthält kein client_email/private_key');

const name = `publishers/${publisher.trim()}/items/${item.trim()}`;

// Zugriffstoken per signiertem JWT (Service-Account, RS256)
async function accessToken() {
    const now = Math.floor(Date.now() / 1000);
    const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = enc({ alg: 'RS256', typ: 'JWT' }) + '.' +
        enc({ iss: key.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 });
    const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
    const res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) fail(`Token-Anfrage abgelehnt (HTTP ${res.status}): ${JSON.stringify(data)}`);
    return data.access_token;
}

async function call(token, method, url, { body, headers } = {}) {
    const res = await fetch(url, { method, headers: { authorization: `Bearer ${token}`, ...headers }, body });
    const text = await res.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
    if (!res.ok) {
        const hint = res.status === 403 || res.status === 401
            ? ' – ist der Service-Account im Dashboard (Publisher → Einstellungen) eingetragen und die Chrome Web Store API im Cloud-Projekt aktiviert?'
            : '';
        fail(`${method} ${url} → HTTP ${res.status}${hint}\n${JSON.stringify(data, null, 2)}`);
    }
    return data;
}

const fetchStatus = (token) => call(token, 'GET', `${API}/v2/${name}:fetchStatus`);

function describe(status) {
    const rev = (r) => r ? `${r.state}${(r.distributionChannels || []).map((c) => ` ${c.crxVersion}`).join(',')}` : '–';
    return `veröffentlicht: ${rev(status.publishedItemRevisionStatus)} · eingereicht: ${rev(status.submittedItemRevisionStatus)}` +
        (status.takenDown ? ' · ENTFERNT (Richtlinienverstoß)' : '') + (status.warned ? ' · VERWARNT' : '');
}

const token = await accessToken();
const status = await fetchStatus(token);
console.log(`Chrome Web Store ${item}: ${describe(status)}`);

const arg = process.argv[2];
if (!arg || arg === '--status') process.exit(0);

// ---------- hochladen ----------
const pending = status.submittedItemRevisionStatus?.state === 'PENDING_REVIEW';
if (pending) {
    fail('Im Chrome Web Store wartet noch eine Version auf die Prüfung. Eine neue Version lässt sich erst danach hochladen – ' +
        'nach der Freigabe in GitHub Actions den Job „Chrome Web Store“ dieses Laufs neu starten.');
}

const zip = readFileSync(arg);
console.log(`Lade ${arg} hoch (${zip.length} Bytes) …`);
let upload = await call(token, 'POST', `${API}/upload/v2/${name}:upload`, { body: zip, headers: { 'content-type': 'application/zip' } });
let state = upload.uploadState;
for (let i = 0; state === 'IN_PROGRESS' && i < 30; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    state = (await fetchStatus(token)).lastAsyncUploadState;
}
if (state !== 'SUCCEEDED') fail(`Upload nicht erfolgreich (Status ${state}): ${JSON.stringify(upload, null, 2)}`);
console.log(`Upload erfolgreich${upload.crxVersion ? ` (Version ${upload.crxVersion})` : ''}.`);

// ---------- einreichen ----------
// DEFAULT_PUBLISH: nach der Prüfung automatisch veröffentlichen, mit der im Dashboard eingestellten Sichtbarkeit
const published = await call(token, 'POST', `${API}/v2/${name}:publish`, {
    body: JSON.stringify({ publishType: 'DEFAULT_PUBLISH' }),
    headers: { 'content-type': 'application/json' }
});
console.log(`Eingereicht, Status: ${published.state}`);
for (const w of published.warningInfo?.warnings || []) console.log(`::warning::${w.reason}: ${w.description}`);
