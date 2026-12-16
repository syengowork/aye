/**
 * Ayesha Kitchen interactive neighborhood map:
 * Satellite overview dissolves into Warm Cream parchment while OpenStreetMap
 * roads, buildings, and waterways draw radially outward from the shop pin.
 *
 * Incremental canvas drawing: each frame strokes only newly revealed segments.
 */
const T = 3.4; // total draw duration (s)

const PALETTE = {
	water: 'rgba(130, 158, 148, 0.72)',        // soft sage-water tone on warm cream
	roadMajor: '#3E1803',                      // Espresso Roast for primary/secondary roads
	roadLocal: 'rgba(122, 56, 12, 0.78)',      // Cinnamon for residential & local streets
	roadFootpath: 'rgba(122, 56, 12, 0.34)',   // Faint Cinnamon for footpaths/tracks
	buildingStroke: 'rgba(122, 56, 12, 0.46)', // Fine architectural outline
	buildingFill: 'rgba(211, 130, 3, 0.18)',   // Warm Amber wash fill
};

function prepare(data) {
	const roads = Array.isArray(data.roads) ? data.roads : [];
	const buildings = Array.isArray(data.buildings) ? data.buildings : [];
	const water = Array.isArray(data.water) ? data.water : [];

	// Iterative max prevents call-stack overflow on dense urban OSM exports
	let maxD = 1;
	for (const r of roads) if (r.d > maxD) maxD = r.d;
	for (const b of buildings) if (b.d > maxD) maxD = b.d;

	const items = [];
	const add = (it, kind) => {
		const p = it?.p;
		if (!Array.isArray(p) || p.length < 4) return;
		const seg = [0];
		for (let i = 2; i < p.length; i += 2) {
			seg.push(seg[seg.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
		}
		const len = seg[seg.length - 1];
		if (len <= 0) return;

		let start;
		let dur;
		if (kind === 'water') {
			start = 0.2;
			dur = 2.2;
		} else if (kind === 'road') {
			start = (it.d / maxD) * T * 0.55;
			dur = 0.35 + Math.min(1.1, len / 1300);
		} else {
			start = 0.25 + (it.d / maxD) * T * 0.62;
			dur = 0.45;
		}
		items.push({
			kind,
			p,
			seg,
			len,
			start,
			dur,
			w: it.w || 1.6,
			faint: !!it.dash,
			done: 0,
			filled: false,
		});
	};

	water.forEach((w) => add(w, 'water'));
	roads.forEach((r) => add(r, 'road'));
	buildings.forEach((b) => add(b, 'building'));
	return items;
}

/** Point at arc-length L along the polyline. */
function pointAt(it, L) {
	const { p, seg } = it;
	let i = 1;
	while (i < seg.length - 1 && seg[i] < L) i++;
	const k = (L - seg[i - 1]) / (seg[i] - seg[i - 1] || 1);
	const a = (i - 1) * 2;
	return [p[a] + (p[a + 2] - p[a]) * k, p[a + 1] + (p[a + 3] - p[a + 1]) * k, i];
}

function style(ctx, it) {
	if (it.kind === 'water') {
		ctx.strokeStyle = PALETTE.water;
		ctx.lineWidth = it.w;
	} else if (it.kind === 'road') {
		ctx.strokeStyle = it.faint
			? PALETTE.roadFootpath
			: it.w >= 6
				? PALETTE.roadMajor
				: PALETTE.roadLocal;
		ctx.lineWidth = it.w;
	} else {
		ctx.strokeStyle = PALETTE.buildingStroke;
		ctx.lineWidth = 1.6;
	}
}

/** Strokes segment [from, to] of an item. */
function stroke(ctx, it, from, to) {
	if (to <= from) return;
	const [x0, y0, i0] = pointAt(it, from);
	const [x1, y1, i1] = pointAt(it, to);
	ctx.beginPath();
	ctx.moveTo(x0, y0);
	for (let i = i0; i < i1; i++) ctx.lineTo(it.p[i * 2], it.p[i * 2 + 1]);
	ctx.lineTo(x1, y1);
	style(ctx, it);
	ctx.stroke();
}

function fill(ctx, it) {
	ctx.beginPath();
	ctx.moveTo(it.p[0], it.p[1]);
	for (let i = 2; i < it.p.length; i += 2) ctx.lineTo(it.p[i], it.p[i + 1]);
	ctx.closePath();
	ctx.fillStyle = PALETTE.buildingFill;
	ctx.fill();
}

export function initMap({ gsap, ScrollTrigger, reduced }) {
	const fig = document.querySelector('[data-vmap]');
	const canvas = fig?.querySelector('[data-vmap-canvas]');
	const json = document.getElementById('vmap-data');
	if (!fig || !canvas || !json) return;

	let data;
	try {
		data = JSON.parse(json.textContent || '{}');
	} catch {
		return;
	}
	if (!data || !data.w || !data.h) return;

	const ctx = canvas.getContext('2d');
	if (!ctx) return;

	const items = prepare(data);
	const pois = [...fig.querySelectorAll('.vmap__poi')].map((el) => ({
		el,
		d: Number(el.dataset.d) || 0,
		on: false,
	}));
	let maxD = 1;
	for (const p of pois) if (p.d > maxD) maxD = p.d;

	let t = 0;
	let running = false;
	let ready = false;

	const setup = () => {
		const r = canvas.getBoundingClientRect();
		if (!r.width || !r.height) {
			ready = false;
			return false;
		}
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		canvas.width = Math.round(r.width * dpr);
		canvas.height = Math.round(r.height * dpr);
		const s = canvas.width / data.w;
		ctx.setTransform(s, 0, 0, s, 0, 0);
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ready = true;
		return true;
	};

	/** Advances drawing to time tt (appends only newly revealed segments). */
	const advance = (tt) => {
		if (!ready) return;
		for (const it of items) {
			if (tt <= it.start || it.done >= it.len) continue;
			const f = Math.min(1, (tt - it.start) / it.dur);
			const to = it.len * (1 - (1 - f) ** 2);
			stroke(ctx, it, it.done, to);
			it.done = to;
			if (f >= 1 && it.kind === 'building' && !it.filled) {
				fill(ctx, it);
				it.filled = true;
			}
		}
		for (const p of pois) {
			if (!p.on && tt > 0.4 + (p.d / maxD) * T * 0.75) {
				p.on = true;
				p.el.classList.add('is-on');
			}
		}
	};

	/** Full redraw after resize up to current elapsed time. */
	const redraw = () => {
		if (!setup()) return;
		ctx.clearRect(0, 0, data.w, data.h);
		items.forEach((it) => {
			it.done = 0;
			it.filled = false;
		});
		advance(t);
	};

	setup();
	const ro = new ResizeObserver(() => redraw());
	ro.observe(canvas);

	const tick = () => {
		t += gsap.ticker.deltaRatio(60) / 60;
		advance(t);
		if (t > T + 1) {
			gsap.ticker.remove(tick);
			running = false;
		}
	};

	const play = () => {
		if (running || t > 0) return;
		fig.classList.add('is-drawing');
		running = true;
		gsap.ticker.add(tick);
	};

	let st = null;
	if (reduced || !ScrollTrigger) {
		fig.classList.add('is-drawing');
		t = T + 1;
		advance(t);
		pois.forEach((p) => {
			p.on = true;
			p.el.classList.add('is-on');
		});
	} else {
		st = ScrollTrigger.create({ trigger: fig, start: 'top 72%', once: true, onEnter: play });
	}

	return () => {
		ro.disconnect();
		if (running) gsap.ticker.remove(tick);
		if (st) st.kill();
	};
}