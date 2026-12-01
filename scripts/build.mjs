// Baut dist/chrome und dist/firefox samt ZIP-Paketen, ohne externe Abhängigkeiten: node scripts/build.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { deflateRawSync, crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const base = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));

// Build-Stempel (Version, Zeit, Commit, „+lokal“ bei uncommitteten Änderungen), erscheint in der Konsole der Webmail.
// So lässt sich nach „Neu laden“ erkennen, welcher Build wirklich läuft.
function buildStamp() {
    let rev = '';
    try {
        rev = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim();
        if (execFileSync('git', ['status', '--porcelain'], { cwd: root }).toString().trim()) rev += '+lokal';
    } catch { rev = 'ohne-git'; }
    return `${base.version} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${rev}`;
}
const stamp = buildStamp();

const TARGETS = {
    // Chrome kennt browser_specific_settings nicht (nur Warnung, aber sauberer ohne)
    chrome: (m) => { delete m.browser_specific_settings; return m; },
    firefox: (m) => m
};

function filesIn(dir) {
    return readdirSync(dir).flatMap((name) => {
        const p = join(dir, name);
        return statSync(p).isDirectory() ? filesIn(p) : [p];
    });
}

// Minimaler ZIP-Writer (Deflate), reicht für Chrome Web Store und addons.mozilla.org
function zip(dir, out) {
    const locals = [], centrals = [];
    let offset = 0;
    for (const file of filesIn(dir).sort()) {
        const name = Buffer.from(relative(dir, file).split(sep).join('/'));
        const data = readFileSync(file);
        const comp = deflateRawSync(data, { level: 9 });
        const crc = crc32(data);
        const head = Buffer.alloc(30);
        head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6);
        head.writeUInt16LE(8, 8); head.writeUInt16LE(0, 10); head.writeUInt16LE(0x21, 12);
        head.writeUInt32LE(crc, 14); head.writeUInt32LE(comp.length, 18); head.writeUInt32LE(data.length, 22);
        head.writeUInt16LE(name.length, 26); head.writeUInt16LE(0, 28);
        const cen = Buffer.alloc(46);
        cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8);
        cen.writeUInt16LE(8, 10); cen.writeUInt16LE(0, 12); cen.writeUInt16LE(0x21, 14);
        cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(data.length, 24);
        cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
        locals.push(head, name, comp);
        centrals.push(cen, name);
        offset += head.length + name.length + comp.length;
    }
    const cd = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10);
    end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
    writeFileSync(out, Buffer.concat([...locals, cd, end]));
}

rmSync(dist, { recursive: true, force: true });
for (const [target, adapt] of Object.entries(TARGETS)) {
    const out = join(dist, target);
    mkdirSync(out, { recursive: true });
    cpSync(join(root, 'src'), join(out, 'src'), { recursive: true });
    const mainJs = join(out, 'src/content/main.js');
    writeFileSync(mainJs, readFileSync(mainJs, 'utf8').replace('__BMO_BUILD__', stamp));
    cpSync(join(root, 'icons'), join(out, 'icons'), { recursive: true });
    writeFileSync(join(out, 'manifest.json'), JSON.stringify(adapt(structuredClone(base)), null, 4) + '\n');
    const pkg = join(dist, `better-mailbox-org-${target}-${base.version}.zip`);
    zip(out, pkg);
    console.log(`${target}: ${relative(root, out)}  →  ${relative(root, pkg)}  (Build ${stamp})`);
}
