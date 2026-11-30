// Erzeugt die Erweiterungs-Icons (PNG) ohne externe Abhängigkeiten: node scripts/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const ACCENT = [91, 104, 154, 255];
const WHITE = [255, 255, 255, 255];
const RED = [217, 48, 37, 255];
const SIZES = [16, 32, 48, 128];
const SS = 4; // Supersampling pro Achse

const inRoundRect = (x, y, x0, y0, x1, y1, r) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const cx = Math.min(Math.max(x, x0 + r), x1 - r);
    const cy = Math.min(Math.max(y, y0 + r), y1 - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const distToSegment = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

// Farbe an Punkt (x, y) in Einheitskoordinaten, Ebenen von hinten nach vorn
function sample(x, y) {
    let c = null;
    if (inRoundRect(x, y, 0, 0, 1, 1, 0.22)) c = ACCENT;
    if (inRoundRect(x, y, 0.16, 0.3, 0.84, 0.76, 0.06)) {
        c = WHITE;
        if (distToSegment(x, y, 0.16, 0.32, 0.5, 0.56) < 0.035 || distToSegment(x, y, 0.84, 0.32, 0.5, 0.56) < 0.035) c = ACCENT;
    }
    const d = Math.hypot(x - 0.78, y - 0.24);
    if (d < 0.22) c = ACCENT;
    if (d < 0.16) c = RED;
    return c;
}

function render(size) {
    const px = Buffer.alloc(size * size * 4);
    for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
            let r = 0, g = 0, b = 0, a = 0;
            for (let sj = 0; sj < SS; sj++) {
                for (let si = 0; si < SS; si++) {
                    const c = sample((i + (si + 0.5) / SS) / size, (j + (sj + 0.5) / SS) / size);
                    if (!c) continue;
                    r += c[0]; g += c[1]; b += c[2]; a += 1;
                }
            }
            const o = (j * size + i) * 4;
            if (a) { px[o] = r / a; px[o + 1] = g / a; px[o + 2] = b / a; }
            px[o + 3] = Math.round((a / (SS * SS)) * 255);
        }
    }
    return px;
}

function png(size, rgba) {
    const chunk = (type, data) => {
        const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
        const td = Buffer.concat([Buffer.from(type), data]);
        const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
        return Buffer.concat([len, td, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8; ihdr[9] = 6; // 8 bit, RGBA
    const raw = Buffer.alloc((size * 4 + 1) * size);
    for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))
    ]);
}

const dir = new URL('../icons/', import.meta.url);
mkdirSync(dir, { recursive: true });
for (const s of SIZES) {
    writeFileSync(new URL(`icon-${s}.png`, dir), png(s, render(s)));
    console.log(`icons/icon-${s}.png`);
}
