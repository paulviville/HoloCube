// Diagram: the three spaces of the Holocube and the six conversions (paper §3, Figure 1b).
//   node figures/diagrams/spaces.mjs > figures/out/fig-spaces.svg
// Generated, not drawn by hand: edit this script and regenerate.

const W = 1200, H = 640;
const INK = "#1f1f1e", INK2 = "#5f5e5a", MUTED = "#8a8984", SURFACE = "#fcfcfb";
const LOCAL = "#2a78d6", REMOTE = "#eb6834", MODEL = "#5f5e5a";
const PANEL_BG = { local: "#eef4fc", model: "#f3f2ef", remote: "#fdf0ea" };

const out = [];
const add = (s) => out.push(s);

// T with a subscript and optional superscript (−1), as SVG text.
const T = (sub, inv = false) => `T<tspan baseline-shift="sub" font-size="75%">${sub}</tspan>${inv ? '<tspan baseline-shift="super" font-size="70%">−1</tspan>' : ""}`;
const text = (x, y, s, { size = 15, anchor = "middle", color = INK, weight = 400, italic = false } = {}) =>
	add(`<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="${color}" font-weight="${weight}"${italic ? ' font-style="italic"' : ""}>${s}</text>`);

// Oblique cube: front square (x, y, s) and a back square shifted by (d, −d).
function cube(x, y, s, color, { fill = "none", dash = false, width = 2 } = {}) {
	const d = s * 0.38;
	const dashAttr = dash ? ' stroke-dasharray="5 4"' : "";
	const F = [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
	const B = F.map(([px, py]) => [px + d, py - d]);
	const poly = (p) => p.map((q) => q.join(",")).join(" ");
	add(`<g stroke="${color}" stroke-width="${width}" stroke-linejoin="round" fill="none"${dashAttr}>`);
	add(`<polygon points="${poly(B)}" stroke-opacity="0.45"/>`);
	for (let i = 0; i < 4; i++) add(`<line x1="${F[i][0]}" y1="${F[i][1]}" x2="${B[i][0]}" y2="${B[i][1]}" stroke-opacity="${i === 3 ? 0.45 : 1}"/>`);
	add(`<polygon points="${poly(F)}" fill="${fill}"/>`);
	add(`<polyline points="${poly([B[0], B[1], B[2]])}"/>`);
	add(`</g>`);
	return { cx: x + s / 2 + d / 2, cy: y + s / 2 - d / 2 };
}

function arrow(x1, y1, x2, y2, color, { curve = 0, width = 2 } = {}) {
	const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 + curve;
	const id = `a${out.length}`;
	add(`<defs><marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${color}"/></marker></defs>`);
	add(`<path d="M${x1},${y1} Q${mx},${my} ${x2},${y2}" fill="none" stroke="${color}" stroke-width="${width}" marker-end="url(#${id})"/>`);
}

function panel(x, w, key, title, subtitle) {
	add(`<rect x="${x}" y="150" width="${w}" height="330" rx="14" fill="${PANEL_BG[key]}"/>`);
	text(x + w / 2, 182, title, { size: 19, weight: 600 });
	text(x + w / 2, 204, subtitle, { size: 13.5, color: INK2 });
}

add(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, -apple-system, Segoe UI, Helvetica, Arial, sans-serif">`);
add(`<rect width="${W}" height="${H}" fill="${SURFACE}"/>`);

// Panels
const P = { local: [40, 320], model: [440, 320], remote: [840, 320] };
panel(...P.local, "local", "Local space", "immersive scene, rendered on the device");
panel(...P.model, "model", "Model space", "the unit cube [−½, ½]³");
panel(...P.remote, "remote", "Remote space", "remote scene, rendered remotely");

/// Local: floor, display, eye
add(`<g stroke="${MUTED}" stroke-width="1" opacity="0.6">`);
for (let i = 0; i < 6; i++) add(`<line x1="${70 + i * 44}" y1="440" x2="${110 + i * 44}" y2="400"/>`);
add(`<line x1="70" y1="440" x2="290" y2="440"/><line x1="110" y1="400" x2="330" y2="400"/>`);
add(`</g>`);
const disp = cube(150, 290, 95, LOCAL, { fill: "rgba(42,120,214,0.08)" });
text(disp.cx + 6, 236, `display = ${T("l")} · cube`, { size: 14, color: LOCAL, weight: 600 });
add(`<circle cx="92" cy="262" r="9" fill="${INK}"/>`);
text(78, 290, "eye e<tspan baseline-shift=\"sub\" font-size=\"75%\">l</tspan>", { size: 13.5 });
add(`<line x1="100" y1="267" x2="152" y2="300" stroke="${INK}" stroke-width="1" stroke-dasharray="3 3" opacity="0.6"/>`);
add(`<line x1="100" y1="267" x2="150" y2="380" stroke="${INK}" stroke-width="1" stroke-dasharray="3 3" opacity="0.6"/>`);
text(200, 462, "content composited at its reconstructed depth", { size: 12.5, color: INK2 });

/// Model: unit cube with axes
const unit = cube(548, 280, 105, MODEL, { fill: "rgba(95,94,90,0.06)" });
add(`<g stroke="${INK2}" stroke-width="1.2">`);
add(`<line x1="${unit.cx}" y1="${unit.cy}" x2="${unit.cx + 50}" y2="${unit.cy}"/>`);
add(`<line x1="${unit.cx}" y1="${unit.cy}" x2="${unit.cx}" y2="${unit.cy - 50}"/>`);
add(`<line x1="${unit.cx}" y1="${unit.cy}" x2="${unit.cx - 26}" y2="${unit.cy + 26}"/>`);
add(`</g>`);
text(unit.cx + 58, unit.cy + 4, "x", { size: 13, color: INK2, anchor: "start", italic: true });
text(unit.cx + 2, unit.cy - 56, "y", { size: 13, color: INK2, italic: true });
text(unit.cx - 34, unit.cy + 40, "z", { size: 13, color: INK2, italic: true });
text(600, 436, "visible faces, Eq. (1)  ·  filtering ‖p<tspan baseline-shift=\"sub\" font-size=\"75%\">m</tspan>‖<tspan baseline-shift=\"sub\" font-size=\"75%\">∞</tspan> &lt; ½, Eq. (5)", { size: 12.5, color: INK2 });
text(600, 456, "annotations hidden outside the cube", { size: 12.5, color: INK2 });

/// Remote: scene content, viewport (rotated, smaller), face cameras
// Remote scene objects: inside the viewport (kept) and outside it (clipped by filtering).
for (const [x, y, r, inside] of [[975, 350, 16, true], [1005, 330, 11, true], [962, 372, 9, true], [1088, 300, 14, false], [902, 420, 12, false], [1108, 392, 15, false]]) {
	add(`<circle cx="${x}" cy="${y}" r="${r}" fill="${REMOTE}" fill-opacity="${inside ? 0.55 : 0.18}" stroke="${REMOTE}" stroke-opacity="${inside ? 0.9 : 0.35}" stroke-dasharray="${inside ? "none" : "3 3"}"/>`);
}
text(1150, 432, "outside: clipped", { size: 11.5, color: INK2, anchor: "end", italic: true });
const vp = cube(940, 300, 82, REMOTE, { fill: "rgba(235,104,52,0.06)" });
text(vp.cx + 4, 250, `viewport = ${T("r")} · cube`, { size: 14, color: REMOTE, weight: 600 });
text(1000, 450, "face cameras (V<tspan baseline-shift=\"sub\" font-size=\"75%\">f</tspan>, P<tspan baseline-shift=\"sub\" font-size=\"75%\">f</tspan>) from e<tspan baseline-shift=\"sub\" font-size=\"75%\">r</tspan>, Eq. (2)–(4)", { size: 12.5, color: INK2 });
text(1000, 470, "annotations stored here (a<tspan baseline-shift=\"sub\" font-size=\"75%\">r</tspan>)", { size: 12.5, color: INK2 });

/// Conversions between adjacent spaces (pairs of straight arrows)
const midY = 330;
arrow(438, midY - 16, 362, midY - 16, LOCAL);           // model -> local : Tl
text(400, midY - 34, T("l"), { size: 17, color: LOCAL, weight: 600 });
text(400, midY - 58, "Model-to-Local", { size: 11.5, color: INK2 });
arrow(362, midY + 16, 438, midY + 16, LOCAL);           // local -> model : Tl^-1
text(400, midY + 48, T("l", true), { size: 17, color: LOCAL, weight: 600 });
text(400, midY + 72, "Local-to-Model", { size: 11.5, color: INK2 });

arrow(762, midY - 16, 838, midY - 16, REMOTE);          // model -> remote : Tr
text(800, midY - 34, T("r"), { size: 17, color: REMOTE, weight: 600 });
text(800, midY - 58, "Model-to-Remote", { size: 11.5, color: INK2 });
arrow(838, midY + 16, 762, midY + 16, REMOTE);          // remote -> model : Tr^-1
text(800, midY + 48, T("r", true), { size: 17, color: REMOTE, weight: 600 });
text(800, midY + 72, "Remote-to-Model", { size: 11.5, color: INK2 });

/// Compositions (arcs over and under the model panel)
arrow(200, 146, 1000, 146, INK, { curve: -110 });       // local -> remote
text(600, 38, `Local-to-Remote:  ${T("r")} · ${T("l", true)}`, { size: 16, weight: 600 });
text(600, 58, "eye position for the face cameras, picked points to annotations", { size: 12.5, color: INK2 });
arrow(1000, 484, 200, 484, INK, { curve: 110 });        // remote -> local
text(600, 596, `Remote-to-Local:  ${T("l")} · ${T("r", true)}`, { size: 16, weight: 600 });
text(600, 616, "reconstructed texels (Eq. 5–6) and annotations back into the local scene", { size: 12.5, color: INK2 });

add(`</svg>`);
process.stdout.write(out.join("\n") + "\n");
