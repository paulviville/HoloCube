// Plot the codec × resolution benchmark: node docs/benchmarks/plot.mjs <results.json> <out.svg>
// Two small multiples sharing the x axis (face resolution): received face frames/s, and round trip.
// One line per colour codec (mean of the passes); every point has a hover tooltip (<title>).
// Palette: validated 6-slot categorical order (dataviz skill); images = circles, video = squares.
import { readFileSync, writeFileSync } from "node:fs";

const [input, output] = process.argv.slice(2);
const results = JSON.parse(readFileSync(input, "utf8"));

const CODECS = [
	["image/jpeg", "JPEG 0.8", "#2a78d6"],
	["image/webp", "WebP 0.8", "#eb6834"],
	["image/png", "PNG", "#1baf7a"],
	["video/h264", "H.264 4 Mbit/s", "#eda100"],
	["video/vp9", "VP9 4 Mbit/s", "#e87ba4"],
	["video/av1", "AV1 4 Mbit/s", "#008300"],
];
const SIZES = [256, 512, 1024, 2048];
const INK = { primary: "#1f1f1e", secondary: "#5f5e5a", muted: "#8a8984", grid: "#e6e5e0", axis: "#bdbcb6", surface: "#fcfcfb" };

const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const series = CODECS.map(([format, label, color]) => ({
	format, label, color, video: format.startsWith("video/"),
	points: SIZES.map((size) => {
		const runs = results.filter((r) => r.colorFormat === format && r.resolution === size);
		return { size, fps: mean(runs.map((r) => r.fps)), rtt: mean(runs.map((r) => r.rttMs)), kB: mean(runs.map((r) => r.kBPerFrame)), n: runs.length };
	}),
}));

const W = 980, H = 488;
const panelW = 420, panelH = 290, top = 136, gap = 80, left = 64;
const panels = [
	{ key: "fps", title: "Face frames received per second", unit: "frames/s", x0: left },
	{ key: "rtt", title: "Round trip (request → frame decoded)", unit: "ms", x0: left + panelW + gap },
];
const niceMax = (v) => { const step = 10 ** Math.floor(Math.log10(v)); return Math.ceil(v / step) * step; };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, -apple-system, Segoe UI, sans-serif">
<rect width="${W}" height="${H}" fill="${INK.surface}"/>
<text x="${left}" y="34" font-size="18" font-weight="600" fill="${INK.primary}">Remote rendering: frame rate and latency by colour codec and face resolution</text>
<text x="${left}" y="56" font-size="12.5" fill="${INK.secondary}">Desktop client, 2–3 visible faces, camera orbiting; depth linear 12-bit + delta + deflate; max 30 fps per face; 2 frames in flight. Mean of 2 passes, 5 × 1 s each.</text>
`;

// Legend (one row above both panels).
let lx = left;
for (const s of series) {
	svg += `<g transform="translate(${lx},84)"><line x1="0" y1="0" x2="22" y2="0" stroke="${s.color}" stroke-width="2"/>${marker(11, 0, s)}<text x="30" y="4" font-size="12.5" fill="${INK.primary}">${esc(s.label)}</text></g>`;
	lx += 30 + s.label.length * 6.6 + 22;
}

function marker(x, y, s, title = "") {
	const t = title ? `<title>${esc(title)}</title>` : "";
	return s.video
		? `<rect x="${x - 4.5}" y="${y - 4.5}" width="9" height="9" rx="1.5" fill="${s.color}" stroke="${INK.surface}" stroke-width="2">${t}</rect>`
		: `<circle cx="${x}" cy="${y}" r="4.5" fill="${s.color}" stroke="${INK.surface}" stroke-width="2">${t}</circle>`;
}

for (const p of panels) {
	const max = niceMax(Math.max(...series.flatMap((s) => s.points.map((q) => q[p.key]))) * 1.05);
	const xs = (i) => p.x0 + 24 + (i * (panelW - 48)) / (SIZES.length - 1);
	const ys = (v) => top + panelH - (v / max) * panelH;
	svg += `<text x="${p.x0}" y="${top - 12}" font-size="13.5" font-weight="600" fill="${INK.primary}">${esc(p.title)}</text>`;
	// Grid + y labels.
	for (let k = 0; k <= 4; k++) {
		const v = (max * k) / 4, y = ys(v);
		svg += `<line x1="${p.x0}" y1="${y}" x2="${p.x0 + panelW}" y2="${y}" stroke="${k ? INK.grid : INK.axis}" stroke-width="1"/>`;
		svg += `<text x="${p.x0 - 8}" y="${y + 4}" font-size="11.5" text-anchor="end" fill="${INK.muted}">${Math.round(v)}</text>`;
	}
	svg += `<text x="${p.x0 - 44}" y="${top + panelH / 2}" font-size="11.5" fill="${INK.secondary}" transform="rotate(-90 ${p.x0 - 44} ${top + panelH / 2})" text-anchor="middle">${p.unit}</text>`;
	SIZES.forEach((size, i) => {
		svg += `<text x="${xs(i)}" y="${top + panelH + 20}" font-size="11.5" text-anchor="middle" fill="${INK.muted}">${size}²</text>`;
	});
	svg += `<text x="${p.x0 + panelW / 2}" y="${top + panelH + 40}" font-size="11.5" text-anchor="middle" fill="${INK.secondary}">face resolution (px)</text>`;
	// Lines, then markers (markers on top, with a surface ring).
	for (const s of series) {
		const d = s.points.map((q, i) => `${i ? "L" : "M"}${xs(i).toFixed(1)},${ys(q[p.key]).toFixed(1)}`).join(" ");
		svg += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>`;
	}
	for (const s of series) {
		s.points.forEach((q, i) => {
			const tip = `${s.label}, ${q.size}²: ${q.fps.toFixed(1)} frames/s, ${q.rtt.toFixed(0)} ms round trip, ${q.kB.toFixed(0)} kB/frame`;
			svg += marker(xs(i), ys(q[p.key]), s, tip);
		});
	}
}
svg += `</svg>\n`;
writeFileSync(output, svg);

// Table view (markdown) on stdout.
console.log(`| Codec | ${SIZES.map((s) => `${s}²`).join(" | ")} |`);
console.log(`|---|${SIZES.map(() => "---").join("|")}|`);
for (const s of series) console.log(`| ${s.label} | ${s.points.map((q) => `${q.fps.toFixed(0)} fps · ${q.rtt.toFixed(0)} ms · ${q.kB.toFixed(0)} kB`).join(" | ")} |`);
