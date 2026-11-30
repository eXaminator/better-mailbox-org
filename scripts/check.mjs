// Statische Prüfung: Syntax aller Scripts, Manifest gültig, alle referenzierten Dateien vorhanden.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const errors = [];
const walk = (dir) => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
});

for (const file of [...walk(join(root, 'src')), ...walk(join(root, 'scripts')), ...walk(join(root, 'test'))]) {
    if (!/\.(m?js)$/.test(file)) continue;
    try { execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }); }
    catch (e) { errors.push(`${relative(root, file)}: ${e.stderr.toString().trim()}`); }
}

const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
if (manifest.version !== pkg.version) errors.push(`Version: manifest.json ${manifest.version} ≠ package.json ${pkg.version}`);

const referenced = [
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action?.default_icon || {}),
    manifest.action?.default_popup,
    manifest.options_ui?.page,
    ...(manifest.content_scripts || []).flatMap((c) => [...(c.js || []), ...(c.css || [])]),
    ...(manifest.web_accessible_resources || []).flatMap((w) => w.resources)
].filter(Boolean);
for (const f of referenced) if (!existsSync(join(root, f))) errors.push(`Manifest verweist auf fehlende Datei: ${f}`);

// Scripts, die die Einstellungsseite lädt
const html = readFileSync(join(root, 'src/options/options.html'), 'utf8');
for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
    if (!existsSync(join(root, 'src/options', src))) errors.push(`options.html verweist auf fehlende Datei: ${src}`);
}

// AMO-Metadaten: gültiges JSON und gültige Werte (siehe addons-server API v5)
const AMO_LICENSES = ['all-rights-reserved', 'MPL-2.0', 'Apache-2.0', 'GPL-2.0-only', 'GPL-3.0-only', 'LGPL-2.1-only', 'LGPL-3.0-only', 'AGPL-3.0-only', 'MIT', 'ISC', 'BSD-2-Clause', 'Unlicense'];
const AMO_CATEGORIES = ['alerts-updates', 'appearance', 'bookmarks', 'download-management', 'feeds-news-blogging', 'games-entertainment', 'language-support', 'photos-music-videos', 'privacy-security', 'search-tools', 'shopping', 'social-communication', 'tabs', 'web-development', 'other'];
try {
    const amo = JSON.parse(readFileSync(join(root, 'amo-metadata.json'), 'utf8'));
    if (!AMO_LICENSES.includes(amo.version?.license)) errors.push(`amo-metadata.json: ungültige Lizenz ${amo.version?.license}`);
    for (const cat of amo.categories?.firefox || []) if (!AMO_CATEGORIES.includes(cat)) errors.push(`amo-metadata.json: ungültige Kategorie ${cat}`);
    const summary = amo.summary?.[amo.default_locale] || '';
    if (!summary || summary.length > 250) errors.push(`amo-metadata.json: Summary fehlt oder ist länger als 250 Zeichen (${summary.length})`);
} catch (e) {
    errors.push(`amo-metadata.json: ${e.message}`);
}

if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
}
console.log(`OK: ${referenced.length} Manifest-Dateien, Syntax aller Scripts geprüft (Version ${manifest.version})`);
