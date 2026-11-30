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

if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
}
console.log(`OK: ${referenced.length} Manifest-Dateien, Syntax aller Scripts geprüft (Version ${manifest.version})`);
