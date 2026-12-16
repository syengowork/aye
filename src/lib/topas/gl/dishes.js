/**
 * Plats assemblés : pinchos, cazuelas et plats hybrides (.glb + garnitures procédurales).
 * Chaque pincho a son origine au centre de la tranche de pain.
 */
import * as THREE from 'three';
import * as F from '@/lib/topas/gl/food';
import { rng, smoothstep } from '@/lib/topas/gl/noise';
import { createSurfaceHitSampler } from '@/lib/topas/gl/models';

const TOP = F.BREAD.top + 0.035; // dessus de la mie

function onTop(r, radius = 0.62, y = TOP) {
	const a = r() * Math.PI * 2;
	const d = Math.sqrt(r()) * radius;
	return new THREE.Vector3(Math.cos(a) * d * F.BREAD.squash, y, Math.sin(a) * d);
}

/** Le Suisse : raclette fondue, cornichon, oignon grelot. */
export function pinchoSuisse(mats, { flag = false, seed = 1 } = {}) {
	const group = new THREE.Group();
	const bread = F.bread(mats, seed);
	const cheese = F.breadCheese(mats, seed);
	const pepper = F.pepper(mats, 50, 0.55, seed + 2);
	pepper.position.y = F.BREAD.h / 2 + 0.04 + 0.085;
	const pepperG = new THREE.Group();
	pepperG.add(pepper);

	const corni = F.cornichon(mats, seed + 3);
	corni.position.set(-0.04, TOP + 0.235, 0.02);
	corni.scale.setScalar(1.15);
	corni.rotation.set(0.12, 0.7, 0.1);

	const onion = F.pearlOnion(mats, 0.21);
	onion.position.set(0.03, TOP + 0.49, 0);

	let pick;
	let wave = null;
	if (flag) {
		const fp = F.flagPick(mats, 2.35);
		pick = fp.group;
		wave = fp.wave;
	} else {
		pick = F.knotPick(mats, 1.55);
	}
	pick.position.set(0.03, -0.12, 0);
	pick.rotation.z = -0.05;

	group.add(bread, cheese, pepperG, corni, onion, pick);
	return { group, parts: { bread, cheese, pepper: pepperG, corni, onion, pick }, wave };
}

/** Pincho poulet paprika, oignon rouge, ciboulette. */
export function pinchoPoulet(mats, { seed = 11 } = {}) {
	const group = new THREE.Group();
	group.add(F.bread(mats, seed));
	const r = rng(seed);
	for (let i = 0; i < 10; i++) {
		const c = F.stewChunk(mats, seed + i, 0.12 + r() * 0.05);
		c.position.copy(onTop(r, 0.55, TOP + 0.05 + r() * 0.08));
		c.rotation.set(r() * 3, r() * 3, r() * 3);
		group.add(c);
	}
	for (let i = 0; i < 2; i++) {
		const o = F.redOnion(mats, Math.PI * (1.05 + r() * 0.2), 0.3 + r() * 0.06);
		o.position.set((i - 0.5) * 0.35, TOP + 0.12, (r() - 0.5) * 0.2);
		o.rotation.set(0, (r() - 0.5) * 1.2, 0);
		group.add(o);
	}
	group.add(F.scatter(F.chiveGeo(), mats.herb, 26, (rr) => onTop(rr, 0.55, TOP + 0.24 + rr() * 0.06), seed + 3));
	const pick = F.knotPick(mats, 1.45);
	pick.position.set(0.02, -0.1, 0.02);
	group.add(pick);
	return { group };
}

/** Le Chalutier : crevettes, sauce cocktail, oignons crispy. */
export function pinchoChalutier(mats, { seed = 21 } = {}) {
	const group = new THREE.Group();
	group.add(F.bread(mats, seed));
	const sauce = new THREE.Mesh(new THREE.SphereGeometry(0.6, 48, 24), mats.cocktail);
	sauce.scale.set(F.BREAD.squash, 0.16, 1);
	sauce.position.y = TOP + 0.02;
	group.add(sauce);
	const r = rng(seed);
	for (let i = 0; i < 2; i++) {
		const s = F.shrimp(mats, seed + i);
		s.scale.setScalar(1.25);
		s.position.set((i - 0.5) * 0.42, TOP + 0.22, (r() - 0.5) * 0.15);
		s.rotation.set(-0.35, (i - 0.5) * 1.4 + r() * 0.3, 0.1);
		group.add(s);
	}
	group.add(F.scatter(F.crispyGeo(), mats.crispy, 22, (rr) => onTop(rr, 0.5, TOP + 0.12 + rr() * 0.1), seed + 2));
	group.add(F.scatter(F.chiveGeo(), mats.herb, 14, (rr) => onTop(rr, 0.5, TOP + 0.2 + rr() * 0.08), seed + 4));
	const pick = F.knotPick(mats, 1.45);
	pick.position.set(0, -0.1, 0);
	group.add(pick);
	return { group };
}

/** Le Pêcheur : thon effiloché, mayo, persil, oignon rouge, citron, paprika. */
export function pinchoPecheur(mats, { seed = 31, flag = false, lite = false } = {}) {
	const group = new THREE.Group();
	group.add(F.bread(mats, seed));
	const RX = 0.66 * F.BREAD.squash;
	const RZ = 0.66;
	const H = 0.52;
	const base = TOP - 0.02;
	const height = (x, z) => base + H * Math.sqrt(Math.max(0, 1 - (x / RX) ** 2 - (z / RZ) ** 2));

	const heap = F.tunaHeap(mats, seed);
	heap.scale.set(0.97, 1.86, 0.97);
	heap.position.y = base - 0.03;
	group.add(heap);
	group.add(F.tunaFlakes(mats, lite ? 170 : 380, height, { rx: RX, rz: RZ, seed }));

	const mayo = F.drizzle(mats, mats.aioli, { width: RX * 1.25, depth: RZ * 1.15, turns: 3, height: (x, z) => height(x, z) + 0.058, radius: 0.04, seed: seed + 1 });
	group.add(mayo);

	const parsleyCols = ['#FFFFFF', '#CFE2BC', '#A9C78F', '#E6F2CC', '#8FB774'].map((c) => new THREE.Color(c));
	group.add(F.sprinkle(F.parsleyGeo(1.05), mats.parsley, lite ? 70 : 140, (x, z) => height(x, z) + 0.05, { rx: RX * 0.88, rz: RZ * 0.88, seed: seed + 2, colors: parsleyCols }));
	group.add(F.sprinkle(F.dustGeo(), mats.dust, 70, (x, z) => height(x, z) + 0.03, { rx: RX * 0.8, rz: RZ * 0.8, seed: seed + 3 }));
	const onionCols = ['#8E2A63', '#B5487F', '#F2DCE7'].map((c) => new THREE.Color(c));
	group.add(F.sprinkle(F.diceGeo(), mats.dice, 16, (x, z) => height(x, z) + 0.02, { rx: RX * 0.75, rz: RZ * 0.75, seed: seed + 4, colors: onionCols }));
	group.add(F.scatter(F.crispyGeo(), mats.crispy, 9, (rr) => {
		const a = rr() * Math.PI * 2;
		const d = Math.sqrt(rr()) * 0.45;
		const x = Math.cos(a) * d;
		const z = Math.sin(a) * d;
		return new THREE.Vector3(x, height(x, z) + 0.03, z);
	}, seed + 5));

	const lemon = F.lemonSlice(mats, 0.34);
	lemon.position.set(-0.12, height(-0.12, 0.34) - 0.02, 0.34);
	lemon.rotation.set(-0.2, 0.15, 0.12);
	group.add(lemon);

	let pick;
	let wave = null;
	if (flag) {
		const fp = F.flagPick(mats, 2.35);
		pick = fp.group;
		wave = fp.wave;
	} else {
		pick = F.knotPick(mats, 1.45);
	}
	pick.position.set(0.08, -0.1, -0.02);
	pick.rotation.z = -0.06;
	group.add(pick);
	return { group, wave };
}

/** Cazuela : cocotte + pommes de terre (+ garniture). */
export function cazuela(mats, { kind = 'suissesse', seed = 41 } = {}) {
	const group = new THREE.Group();
	const pot = F.cazuelaPot(mats);
	group.add(pot);
	const r = rng(seed);
	const cubes = [];
	const layers = [[0.1, 0.62, 9], [0.32, 0.55, 7], [0.5, 0.38, 4]];
	for (const [y, rad, n] of layers) {
		for (let i = 0; i < n; i++) {
			const isChorizo = kind === 'piqo' && r() < 0.35;
			const c = F.cube(mats, isChorizo ? 'chorizo' : 'potato', seed + cubes.length);
			const a = (i / n) * Math.PI * 2 + r() * 0.6;
			const d = rad * (0.55 + r() * 0.45);
			c.position.set(Math.cos(a) * d, y + 0.14 + r() * 0.05, Math.sin(a) * d);
			c.rotation.set(r() * 0.8, r() * 3, r() * 0.8);
			c.userData.rest = c.position.clone();
			c.userData.restRot = c.rotation.clone();
			cubes.push(c);
			group.add(c);
		}
	}
	let topping = null;
	let dust = null;
	const extras = [];
	if (kind === 'suissesse') {
		const H = (x, z) => {
			let acc = 0;
			for (const c of cubes) {
				const p = c.userData.rest;
				const d = Math.hypot(x - p.x, z - p.z);
				const top = p.y + 0.135 - (d / 0.26) ** 2 * 0.28;
				acc += Math.exp(top / 0.028);
			}
			acc += Math.exp(0.42 / 0.028);
			let h = 0.028 * Math.log(acc) + 0.008;
			const rr = Math.hypot(x, z);
			h += (0.44 - h) * smoothstep(0.82, 1.0, rr);
			return h;
		};
		topping = F.meltBlanket(mats, H, { R: 1.0, seed });
		topping.userData.baseY = 0;
		group.add(topping);
		const place = (o, x, z, lift, yaw, tilt = 0.15) => {
			o.position.set(x, H(x, z) + lift, z);
			o.rotation.set(tilt * (r() - 0.5) * 2, yaw, tilt * (r() - 0.5) * 2);
			extras.push(o);
			group.add(o);
		};
		for (let i = 0; i < 2; i++) {
			const c = F.cornichon(mats, seed + 9 + i);
			c.scale.setScalar(0.72);
			const x = (i - 0.5) * 0.62;
			const z = (r() - 0.5) * 0.3;
			place(c, x, z, 0.075, 0.6 + i * 2.1 + r() * 0.5);
		}
		const spots = [[-0.1, -0.38], [0.32, 0.28], [-0.4, 0.2]];
		spots.forEach(([x, z], i) => {
			const o = F.pearlOnion(mats, 0.14 + i * 0.01, i + 4);
			place(o, x, z, 0.1, r() * 6, 0.35);
		});
		dust = F.sprinkle(new THREE.IcosahedronGeometry(0.008, 0), mats.pepper, 90, (x, z) => H(x, z) + 0.008, { rx: 0.8, rz: 0.8, seed: seed + 5 });
		dust.visible = false;
		group.add(dust);
	} else {
		topping = F.drizzle(mats, mats.cocktail, { width: 1.4, depth: 1.05, turns: 7, height: (x, z) => 0.7 + 0.14 * Math.max(0, 1 - (x * x + z * z) / 0.6), radius: 0.02, seed });
		topping.userData.baseY = 0;
		group.add(topping);
	}
	const forks = [];
	for (const s of [-1, 1]) {
		const f = F.woodFork(mats);
		f.position.set(s * 0.45, 1.05, -0.15 * s);
		f.rotation.set(-0.9, s * 0.5, s * 0.25);
		forks.push(f);
		group.add(f);
	}
	return { group, cubes, topping, extras, forks, dust };
}

/** Procedural fallback watermelon wedge if /models/watermelon-slice.glb is not exported yet. */
function fallbackWatermelonSlice(mats) {
	const g = new THREE.Group();
	const wedge = new THREE.Mesh(
		new THREE.CylinderGeometry(0.28, 0.28, 0.12, 24, 1, false, 0, Math.PI / 3),
		mats.watermelonFlesh
	);
	wedge.rotation.x = Math.PI / 2;
	wedge.castShadow = true;
	g.add(wedge);
	return g;
}

/** Clones the Blender watermelon-slice.glb model (with packed PBR flesh, striped rind & 3D seeds). */
export function watermelonSliceModel(mats) {
	const base = mats.models?.watermelonSlice
		? mats.models.watermelonSlice.clone(true)
		: fallbackWatermelonSlice(mats);
	base.traverse((obj) => {
		if (!obj.isMesh) return;
		const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
		if (!mat || !mat.map) {
			const n = (obj.name || '').toLowerCase();
			if (n.includes('rind')) obj.material = mats.watermelonRind;
			else if (n.includes('seed')) obj.material = mats.watermelonSeed;
			else obj.material = mats.watermelonFlesh;
		}
		obj.castShadow = true;
		obj.receiveShadow = true;
	});
	return base;
}

/** Hero floating bakery & patisserie orbit items around the 2-tier celebration cake. */
export function floatingIngredients(mats) {
	const items = [];
	const add = (m, s = 1) => {
		m.scale.multiplyScalar(s);
		items.push(m);
	};
	// 3 interactive warm farm-brown eggs (crack on cake impact → Baker's Magic absorption)
	add(F.farmEgg(mats, { size: 1.05, seed: 101, tone: 'warm' }));
	add(F.farmEgg(mats, { size: 0.96, seed: 202, tone: 'deep' }));
	add(F.farmEgg(mats, { size: 1.0, seed: 303, tone: 'speckled' }));

	// Glazed donuts (vanilla bean with sprinkles + rich dark chocolate)
	add(F.glazedDonut(mats, { flavor: 'vanilla', R: 0.25, tube: 0.105, seed: 51 }), 1.15);
	add(F.glazedDonut(mats, { flavor: 'chocolate', R: 0.23, tube: 0.098, seed: 52 }), 1.08);

	// Artisanal biscuits (golden chocolate-chip cookie + scalloped butter shortbread)
	add(F.bakeryBiscuit(mats, { style: 'chocchip', radius: 0.28, seed: 61 }), 1.15);
	add(F.bakeryBiscuit(mats, { style: 'shortbread', radius: 0.26, seed: 62 }), 1.1);

	// French macarons (blush rose matching the cake + Ayesha warm amber)
	add(F.macaron(mats, { tone: 'rose', radius: 0.23, seed: 71 }), 1.15);
	add(F.macaron(mats, { tone: 'amber', radius: 0.21, seed: 72 }), 1.08);

	// Fresh fruit accents (glossy strawberries, watermelon wedges & bright lemon slices)
	add(F.strawberry(mats, { size: 1.12, seed: 81 }));
	add(F.strawberry(mats, { size: 0.96, seed: 82 }));
	add(watermelonSliceModel(mats), 1.35);
	add(watermelonSliceModel(mats), 1.05);
	add(F.lemonSlice(mats, 0.3));
	add(F.lemonSlice(mats, 0.24));
	add(F.cheeseWedge(mats, 0.4, 1), 1.35);
	add(F.cheeseWedge(mats, 0.34, 2), 1.35);
	return items;
}

/** JSON-safe Vector3 coercion for anchors cloned through Object3D.clone(true). */
function toVec3(v, fallback) {
	if (v && typeof v.x === 'number' && typeof v.y === 'number' && typeof v.z === 'number') {
		return new THREE.Vector3(v.x, v.y, v.z);
	}
	return fallback.clone();
}

/**
 * Preserves packed PBR materials from ugali-bowl.glb, falling back to procedural mats
 * only if a mesh has no BaseColor texture map.
 */
function ensureUgaliBowlMaterials(base, mats) {
	base.traverse((obj) => {
		if (!obj.isMesh) return;
		if (obj.geometry && !obj.geometry.attributes.normal) {
			obj.geometry.computeVertexNormals();
		}
		const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
		const hasPbrMap = Boolean(mat && mat.map);
		if (!hasPbrMap) {
			const name = (obj.name || '').toLowerCase();
			if (name.includes('ugali')) obj.material = mats.ugali;
			else if (name.includes('stew')) obj.material = mats.stewGravy;
			else if (name.includes('sukuma')) obj.material = mats.sukuma;
			else if (name.includes('bowl')) obj.material = mats.bowl;
		}
		obj.castShadow = true;
		obj.receiveShadow = true;
	});
}

/** Procedural fallback ugali-in-a-bowl used if /models/ugali-bowl.glb is not exported yet. */
function fallbackUgaliBowl(mats) {
	const g = new THREE.Group();

	const bowlProf = [
		[0, 0], [0.64, 0], [0.75, 0.04], [0.92, 0.24], [1.04, 0.52], [1.08, 0.72],
		[1.06, 0.77], [1.0, 0.74], [0.95, 0.48], [0.82, 0.24], [0.6, 0.12], [0, 0.11],
	].map(([r, y]) => new THREE.Vector2(r, y));
	const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlProf, 72), mats.bowl);
	bowl.name = 'Bowl';
	bowl.castShadow = true;
	bowl.receiveShadow = true;
	g.add(bowl);

	const ugaliGeo = new THREE.SphereGeometry(0.84, 64, 36);
	const pos = ugaliGeo.attributes.position;
	for (let i = 0; i < pos.count; i++) {
		const x = pos.getX(i);
		const y = pos.getY(i);
		const z = pos.getZ(i);
		const ny = y < 0 ? y * 0.45 : Math.pow(y / 0.84, 0.82) * 0.74;
		pos.setXYZ(i, x * 1.04, ny, z * 1.04);
	}
	ugaliGeo.computeVertexNormals();
	const ugali = new THREE.Mesh(ugaliGeo, mats.ugali);
	ugali.name = 'Ugali';
	ugali.position.y = 0.48;
	ugali.castShadow = true;
	ugali.receiveShadow = true;
	g.add(ugali);

	g.userData.bounds = { width: 2.16, height: 1.22, depth: 2.16, topY: 1.22 };
	g.userData.anchors = {};
	g.userData.physics = { mass: 1.45, restitution: 0.18, friction: 0.72, colliderRadius: 1.1 };
	return g;
}

/** Rising procedural steam wisps that trail naturally behind bowl swipes and spins. */
function createSteamWisps(origin) {
	const g = new THREE.Group();
	g.position.copy(origin);

	const wisps = [];
	for (let i = 0; i < 4; i++) {
		const geo = new THREE.PlaneGeometry(0.22, 0.92, 4, 16);
		geo.translate(0, 0.46, 0);
		const basePos = geo.attributes.position.array.slice();
		const mat = new THREE.MeshBasicMaterial({
			color: 0xfff8ee,
			transparent: true,
			opacity: 0,
			depthWrite: false,
			side: THREE.DoubleSide,
		});
		const m = new THREE.Mesh(geo, mat);
		const a = (i / 4) * Math.PI * 2 + 0.4;
		m.position.set(Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22);
		m.rotation.y = a;
		m.castShadow = false;
		m.receiveShadow = false;
		g.add(m);
		wisps.push({ mesh: m, geo, basePos, phase: i * 1.57, speed: 0.85 + i * 0.12 });
	}

	const update = (t, amp = 1, velX = 0, velZ = 0) => {
		const trailX = Math.max(-0.45, Math.min(0.45, -velX * 0.09));
		const trailZ = Math.max(-0.45, Math.min(0.45, -velZ * 0.09));
		const turb = Math.min(1.8, Math.max(0.8, amp));
		for (const w of wisps) {
			const cycle = (t * 0.28 * w.speed + w.phase / (Math.PI * 2)) % 1;
			const fade = Math.sin(cycle * Math.PI);
			w.mesh.material.opacity = 0.1 * fade;
			w.mesh.position.y = cycle * 0.52;

			const pos = w.geo.attributes.position;
			for (let k = 0; k < pos.count; k++) {
				const bx = w.basePos[k * 3];
				const by = w.basePos[k * 3 + 1];
				const hNorm = by / 0.92;
				const swayX =
					Math.sin(by * 5.2 - t * 2.2 * w.speed + w.phase) * 0.13 * hNorm * turb +
					trailX * hNorm * hNorm;
				const swayZ =
					Math.cos(by * 4.4 - t * 1.7 * w.speed + w.phase) * 0.09 * hNorm * turb +
					trailZ * hNorm * hNorm;
				const taper = 1.0 - Math.abs(hNorm - 0.45) * 0.85;
				pos.setXYZ(k, bx * Math.max(0.25, taper) + swayX, by, swayZ);
			}
			pos.needsUpdate = true;
		}
	};

	return { group: g, update };
}

/**
 * Perfected Hybrid Hero Dish:
 * Blender ugali-bowl.glb geometry + calibrated Three.js PBR stoneware/ugali/stew/sukuma materials
 * + Normal-aligned raycasted nyama stew chunks, kachumbari, fresh dhania, reactive steam & flag.
 */
export function ugaliBowlHero(mats, { flag = true, seed = 33, lite = false } = {}) {
	const group = new THREE.Group();

	const base = mats.models?.ugaliBowl
		? mats.models.ugaliBowl.clone(true)
		: fallbackUgaliBowl(mats);
	ensureUgaliBowlMaterials(base, mats);
	group.add(base);

	const bounds = base.userData.bounds || { topY: 1.2 };
	const anchors = base.userData.anchors || {};
	const physics = base.userData.physics || {
		mass: 1.45,
		restitution: 0.18,
		friction: 0.72,
		colliderRadius: 1.1,
	};

	const hitAll = createSurfaceHitSampler(base, ['ugali', 'stew', 'sukuma'], bounds.topY);
	const hitUgali = createSurfaceHitSampler(base, ['ugali'], bounds.topY);
	const UP = new THREE.Vector3(0, 1, 0);
	const qAlign = new THREE.Quaternion();
	const qSpin = new THREE.Quaternion();
	const m4 = new THREE.Matrix4();
	const sc = new THREE.Vector3();
	const posV = new THREE.Vector3();

	const r = rng(seed);

	// 1. Glazed beef/nyama stew chunks nestled physically along the stew pocket & ugali shoulder
	const chunkCount = lite ? 4 : 7;
	for (let i = 0; i < chunkCount; i++) {
		const a = -0.95 + (i / Math.max(1, chunkCount - 1)) * 2.15 + (r() - 0.5) * 0.18;
		const dist = 0.62 + r() * 0.24;
		const x = Math.cos(a) * dist;
		const z = Math.sin(a) * dist;
		const sample = hitAll(x, z, 0.042);
		const chunk = F.stewChunk(mats, seed + i * 3, 0.115 + r() * 0.045);
		chunk.position.set(x, sample.y, z);
		chunk.rotation.set(r() * 3, r() * 3, r() * 3);
		group.add(chunk);
	}

	// 2. Glossy stew gravy drizzle hugging the exact ugali shoulder contour (safe fallback to stew pool)
	const gravy = F.drizzle(mats, mats.stewGravy, {
		width: 0.58,
		depth: 0.4,
		turns: 2,
		height: (x, z) => {
			const uHit = hitUgali(x + 0.16, z, 0.014);
			return uHit.hit ? uHit.y : hitAll(x + 0.16, z, 0.018).y;
		},
		radius: 0.024,
		seed: seed + 1,
	});
	gravy.position.x = 0.16;
	group.add(gravy);

	// 3. Normal-aligned Kachumbari: vibrant diced tomatoes + crisp red onion rings
	const tomatoCols = ['#E53220', '#F04930', '#C42216'].map((c) => new THREE.Color(c));
	const tomatoCount = lite ? 10 : 20;
	const tomatoIm = new THREE.InstancedMesh(F.diceGeo(), mats.tomato, tomatoCount);
	for (let i = 0; i < tomatoCount; i++) {
		const a = r() * Math.PI * 2;
		const d = Math.sqrt(r());
		const x = Math.cos(a) * d * 0.56;
		const z = Math.sin(a) * d * 0.52;
		const sample = hitAll(x, z, 0.018);
		qAlign.setFromUnitVectors(UP, sample.normal);
		qSpin.setFromAxisAngle(UP, r() * Math.PI * 2);
		qAlign.multiply(qSpin);
		const s = 0.65 + r() * 0.65;
		sc.set(s, s, s);
		posV.set(x, sample.y, z);
		m4.compose(posV, qAlign, sc);
		tomatoIm.setMatrixAt(i, m4);
		tomatoIm.setColorAt(i, tomatoCols[Math.floor(r() * tomatoCols.length)]);
	}
	tomatoIm.instanceMatrix.needsUpdate = true;
	if (tomatoIm.instanceColor) tomatoIm.instanceColor.needsUpdate = true;
	tomatoIm.castShadow = true;
	group.add(tomatoIm);

	for (let i = 0; i < 3; i++) {
		const ring = F.redOnion(mats, Math.PI * (1.08 + r() * 0.28), 0.2 + r() * 0.05, {
			seed: seed + i,
		});
		const a = -0.35 + i * 0.65;
		const dist = 0.28 + r() * 0.22;
		const x = Math.cos(a) * dist;
		const z = Math.sin(a) * dist;
		const sample = hitAll(x, z, 0.028);
		ring.position.set(x, sample.y, z);
		qAlign.setFromUnitVectors(UP, sample.normal);
		qSpin.setFromEuler(new THREE.Euler(Math.PI / 2, r() * Math.PI * 2, (r() - 0.5) * 0.25));
		ring.quaternion.copy(qAlign).multiply(qSpin);
		group.add(ring);
	}

	// 4. Fresh chopped Dhania (coriander) aligned along the dome & stew contour
	const dhaniaCols = ['#FFFFFF', '#CFE2BC', '#9CC47C', '#7EAD5F'].map((c) => new THREE.Color(c));
	const dhaniaCount = lite ? 32 : 72;
	const dhaniaIm = new THREE.InstancedMesh(F.parsleyGeo(1.1), mats.parsley, dhaniaCount);
	for (let i = 0; i < dhaniaCount; i++) {
		const a = r() * Math.PI * 2;
		const d = Math.sqrt(r());
		const x = Math.cos(a) * d * 0.62;
		const z = Math.sin(a) * d * 0.6;
		const sample = hitAll(x, z, 0.02);
		qAlign.setFromUnitVectors(UP, sample.normal);
		qSpin.setFromEuler(new THREE.Euler(Math.PI / 2 + (r() - 0.5) * 0.45, r() * Math.PI * 2, 0));
		qAlign.multiply(qSpin);
		const s = 0.65 + r() * 0.75;
		sc.set(s, s, s);
		posV.set(x, sample.y, z);
		m4.compose(posV, qAlign, sc);
		dhaniaIm.setMatrixAt(i, m4);
		dhaniaIm.setColorAt(i, dhaniaCols[Math.floor(r() * dhaniaCols.length)]);
	}
	dhaniaIm.instanceMatrix.needsUpdate = true;
	if (dhaniaIm.instanceColor) dhaniaIm.instanceColor.needsUpdate = true;
	group.add(dhaniaIm);

	// 5. Rising hot steam wisps anchored cleanly via JSON-safe toVec3()
	let steam = null;
	if (!lite) {
		const steamOrigin = toVec3(
			anchors.Anchor_Steam,
			new THREE.Vector3(0, bounds.topY + 0.05, 0)
		);
		steam = createSteamWisps(steamOrigin);
		group.add(steam.group);
	}

	// 6. Waving brand flag planted cleanly at Anchor_Flag
	let flagWave = null;
	if (flag) {
		const fp = F.flagPick(mats, 1.92);
		fp.group.position.copy(
			toVec3(
				anchors.Anchor_Flag,
				new THREE.Vector3(0.05, bounds.topY - 0.45, -0.03)
			)
		);
		fp.group.rotation.z = -0.06;
		flagWave = fp.wave;
		group.add(fp.group);
	}

	// Combined per-frame animator receiving dynamic motion from scenes.js
	const wave = (t, amp = 1, velX = 0, velZ = 0) => {
		if (flagWave) flagWave(t, amp, velX);
		if (steam) steam.update(t, amp, velX, velZ);
	};

	return { group, wave, physics };
}

/** Preserves packed PBR maps from loaded-fries-box.glb; falls back only if a mesh has no BaseColor map. */
function ensureLoadedFriesMaterials(base, mats) {
	base.traverse((obj) => {
		if (!obj.isMesh) return;
		if (obj.geometry && !obj.geometry.attributes.normal) {
			obj.geometry.computeVertexNormals();
		}
		const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
		const hasPbrMap = Boolean(mat && mat.map);
		if (!hasPbrMap) {
			const name = (obj.name || '').toLowerCase();
			if (name.includes('kraft') || name.includes('box')) obj.material = mats.kraft;
			else if (name.includes('liner')) obj.material = mats.aioli;
			else if (name.includes('fries')) obj.material = mats.friesGold;
			else if (name.includes('cheese')) obj.material = mats.cheese;
			else if (name.includes('whitesauce')) obj.material = mats.aioli;
			else if (name.includes('redsauce')) obj.material = mats.pimento;
			else if (name.includes('meat') || name.includes('glazed') || name.includes('bites')) obj.material = mats.stewGravy;
			else if (name.includes('jalapeno') || name.includes('scallion')) obj.material = mats.parsley;
			else if (name.includes('pico')) obj.material = mats.tomato;
		}
		obj.castShadow = true;
		obj.receiveShadow = true;
	});
}

/** Procedural fallback takeout box if /models/loaded-fries-box.glb is not exported yet. */
function fallbackLoadedFriesBox(mats) {
	const g = new THREE.Group();
	const boxGeo = new THREE.BoxGeometry(1.75, 0.78, 1.4);
	boxGeo.translate(0, 0.39, 0);
	const box = new THREE.Mesh(boxGeo, mats.kraft);
	box.name = 'KraftBox';
	box.castShadow = true;
	box.receiveShadow = true;
	g.add(box);

	const moundGeo = new THREE.SphereGeometry(0.75, 32, 18);
	moundGeo.scale(1.05, 0.55, 0.85);
	moundGeo.translate(0, 0.82, 0);
	const mound = new THREE.Mesh(moundGeo, mats.friesGold);
	mound.name = 'FriesPile';
	mound.castShadow = true;
	mound.receiveShadow = true;
	g.add(mound);

	g.userData.bounds = { width: 2.2, height: 1.35, depth: 1.8, topY: 1.2 };
	g.userData.anchors = {};
	g.userData.physics = { mass: 1.15, restitution: 0.24, friction: 0.68, colliderRadius: 1.18 };
	return g;
}

/**
 * Perfected Hybrid Hero Dish V2:
 * Blender loaded-fries-box.glb (Low-profile #3/#8 Kraft Box + Crinkle Fries + Melted Cheddar
 * + Spiced Meat + Hollow Jalapenos + Scallions + Pico + Opposite-Moving Red & White Sauces)
 * + Raycasted fresh dhania accents, velocity-trailing steam wisps & waving brand flag.
 */
export function loadedFriesHero(mats, { flag = true, seed = 33, lite = false } = {}) {
	const group = new THREE.Group();

	const hasGlb = Boolean(mats.models?.loadedFriesBox);
	const base = hasGlb
		? mats.models.loadedFriesBox.clone(true)
		: fallbackLoadedFriesBox(mats);
	ensureLoadedFriesMaterials(base, mats);
	group.add(base);

	const bounds = base.userData.bounds || { topY: 1.25 };
	const anchors = base.userData.anchors || {};
	const physics = base.userData.physics || {
		mass: 1.15,
		restitution: 0.24,
		friction: 0.68,
		colliderRadius: 1.18,
	};

	const hitFood = createSurfaceHitSampler(
		base,
		['fries', 'cheese', 'meat', 'jalapeno', 'whitesauce', 'redsauce'],
		bounds.topY * 0.56
	);
	const UP = new THREE.Vector3(0, 1, 0);
	const qAlign = new THREE.Quaternion();
	const qSpin = new THREE.Quaternion();
	const m4 = new THREE.Matrix4();
	const sc = new THREE.Vector3();
	const posV = new THREE.Vector3();
	const r = rng(seed);

	// Fallback procedural opposite white & red sauces only if the .glb hasn't been exported yet
	if (!hasGlb) {
		const redFallback = F.drizzle(mats, mats.pimento, {
			width: 0.92,
			depth: 0.64,
			turns: 3,
			height: (x, z) => hitFood(x, z, 0.02).y,
			radius: 0.024,
			seed: seed + 1,
		});
		redFallback.rotation.y = -0.82;
		group.add(redFallback);

		const whiteFallback = F.drizzle(mats, mats.aioli, {
			width: 0.96,
			depth: 0.68,
			turns: 3,
			height: (x, z) => hitFood(x, z, 0.042).y,
			radius: 0.025,
			seed: seed + 2,
		});
		whiteFallback.rotation.y = 0.72;
		group.add(whiteFallback);
	}

	// Light procedural sprinkle of fresh chopped dhania / herb leaves catching rim light
	const dhaniaCols = ['#FFFFFF', '#D6E8C2', '#9CC47C', '#7EAD5F'].map((c) => new THREE.Color(c));
	const dhaniaCount = lite ? 18 : 36;
	const dhaniaIm = new THREE.InstancedMesh(F.parsleyGeo(1.05), mats.parsley, dhaniaCount);
	for (let i = 0; i < dhaniaCount; i++) {
		const a = r() * Math.PI * 2;
		const d = Math.sqrt(r());
		const x = Math.cos(a) * d * 0.68;
		const z = Math.sin(a) * d * 0.52 + 0.03;
		const sample = hitFood(x, z, 0.022);
		qAlign.setFromUnitVectors(UP, sample.normal);
		qSpin.setFromEuler(new THREE.Euler(Math.PI / 2 + (r() - 0.5) * 0.45, r() * Math.PI * 2, 0));
		qAlign.multiply(qSpin);
		const s = 0.6 + r() * 0.7;
		sc.set(s, s, s);
		posV.set(x, sample.y, z);
		m4.compose(posV, qAlign, sc);
		dhaniaIm.setMatrixAt(i, m4);
		dhaniaIm.setColorAt(i, dhaniaCols[Math.floor(r() * dhaniaCols.length)]);
	}
	dhaniaIm.instanceMatrix.needsUpdate = true;
	if (dhaniaIm.instanceColor) dhaniaIm.instanceColor.needsUpdate = true;
	group.add(dhaniaIm);

	// Rising hot steam wisps anchored cleanly via JSON-safe toVec3()
	let steam = null;
	if (!lite) {
		const steamOrigin = toVec3(
			anchors.Anchor_Steam,
			new THREE.Vector3(0, bounds.topY * 0.62 + 0.08, 0)
		);
		steam = createSteamWisps(steamOrigin);
		group.add(steam.group);
	}

	// Waving brand flag planted into the fries crown, framed cleanly in front of the open kraft lid
	let flagWave = null;
	if (flag) {
		const fp = F.flagPick(mats, 1.98);
		fp.group.position.copy(
			toVec3(
				anchors.Anchor_Flag,
				new THREE.Vector3(0.12, bounds.topY * 0.48, 0.06)
			)
		);
		fp.group.rotation.z = -0.05;
		flagWave = fp.wave;
		group.add(fp.group);
	}

	const wave = (t, amp = 1, velX = 0, velZ = 0) => {
		if (flagWave) flagWave(t, amp, velX);
		if (steam) steam.update(t, amp, velX, velZ);
	};

	return { group, wave, physics };
}

/** Preserves packed PBR maps from hello-kitty-cake.glb; falls back only if a mesh has no BaseColor map. */
function ensureCakeMaterials(base, mats) {
	base.traverse((obj) => {
		if (!obj.isMesh) return;
		if (obj.geometry && !obj.geometry.attributes.normal) {
			obj.geometry.computeVertexNormals();
		}
		const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
		const hasPbrMap = Boolean(mat && mat.map);
		if (!hasPbrMap) {
			const name = (obj.name || '').toLowerCase();
			if (name.includes('board') || name.includes('pearl') || name.includes('kitty')) obj.material = mats.aioli;
			else if (name.includes('toptier')) obj.material = mats.cakeBlush;
			else obj.material = mats.cakeRose;
		}
		obj.castShadow = true;
		obj.receiveShadow = true;
	});
}

/** Procedural fallback 2-tier pink cake if /models/hello-kitty-cake.glb is not exported yet. */
function fallbackHelloKittyCake(mats) {
	const g = new THREE.Group();
	const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.86, 0.88, 48), mats.cakeRose);
	bot.position.y = 0.48;
	const top = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.58, 0.86, 48), mats.cakeBlush);
	top.position.y = 1.32;
	g.add(bot, top);
	g.userData.bounds = { width: 2.0, height: 1.8, depth: 2.0, topY: 1.75 };
	g.userData.anchors = {};
	g.userData.physics = { mass: 1.65, restitution: 0.16, friction: 0.78, colliderRadius: 1.05 };
	return g;
}

/** Floating pastel-pink & gold cake shimmer motes that drift gracefully with cake motion. */
function createCakeSparkles(origin) {
	const g = new THREE.Group();
	g.position.copy(origin);
	const geo = new THREE.OctahedronGeometry(0.028, 0);
	const colors = [0xffd875, 0xffb3cf, 0xfff7e6];
	const motes = [];
	for (let i = 0; i < 12; i++) {
		const mat = new THREE.MeshBasicMaterial({
			color: colors[i % colors.length],
			transparent: true,
			opacity: 0,
			depthWrite: false,
		});
		const m = new THREE.Mesh(geo, mat);
		m.castShadow = false;
		m.receiveShadow = false;
		g.add(m);
		motes.push({
			mesh: m,
			angle: (i / 12) * Math.PI * 2,
			radius: 0.28 + (i % 4) * 0.18,
			phase: i * 0.52,
			speed: 0.34 + (i % 3) * 0.1,
		});
	}

	const update = (t, amp = 1, velX = 0, velZ = 0) => {
		const driftX = Math.max(-0.35, Math.min(0.35, -velX * 0.07));
		const driftZ = Math.max(-0.35, Math.min(0.35, -velZ * 0.07));
		const boost = Math.min(1.8, Math.max(0.85, amp));
		for (const item of motes) {
			const cycle = (t * item.speed + item.phase) % 1;
			const fade = Math.sin(cycle * Math.PI);
			const a = item.angle + t * 0.45;
			item.mesh.position.set(
				Math.cos(a) * item.radius + driftX * cycle,
				cycle * 0.78 - 0.12,
				Math.sin(a) * item.radius + driftZ * cycle
			);
			const twinkle = (0.55 + 0.45 * Math.sin(t * 7 + item.phase * 6)) * fade;
			item.mesh.scale.setScalar(Math.max(0.001, twinkle * boost));
			item.mesh.rotation.set(t * 1.4, t * 2.1, item.phase);
			item.mesh.material.opacity = 0.85 * twinkle;
		}
	};

	return { group: g, update };
}

/**
 * Hybrid Hero 2-Tier Hello Kitty Celebration Cake:
 * Blender hello-kitty-cake.glb (Piped Rosettes, Blush Spatula Top Tier, Die-Cut Hello Kitty
 * Fondant Toppers, Metallic Gold-Edged Pink Butterflies & Sugar Pearls)
 * + Pastel-gold floating shimmer motes & waving brand flag.
 */
export function helloKittyCakeHero(mats, { flag = true, seed = 33, lite = false } = {}) {
	const group = new THREE.Group();

	const base = mats.models?.helloKittyCake
		? mats.models.helloKittyCake.clone(true)
		: fallbackHelloKittyCake(mats);
	ensureCakeMaterials(base, mats);
	group.add(base);

	const bounds = base.userData.bounds || { topY: 1.85 };
	const anchors = base.userData.anchors || {};
	const physics = base.userData.physics || {
		mass: 1.65,
		restitution: 0.16,
		friction: 0.78,
		colliderRadius: 1.08,
	};

	let sparkles = null;
	if (!lite) {
		const sparkleOrigin = toVec3(
			anchors.Anchor_Sparkle,
			new THREE.Vector3(0, bounds.topY * 0.9, 0)
		);
		sparkles = createCakeSparkles(sparkleOrigin);
		group.add(sparkles.group);
	}

	let flagWave = null;
	if (flag) {
		const fp = F.flagPick(mats, 1.38);
		fp.group.position.copy(
			toVec3(
				anchors.Anchor_Flag,
				new THREE.Vector3(0, bounds.topY * 0.76, -0.05)
			)
		);
		fp.group.rotation.z = -0.04;
		flagWave = fp.wave;
		group.add(fp.group);
	}

	const wave = (t, amp = 1, velX = 0, velZ = 0) => {
		if (flagWave) flagWave(t, amp, velX);
		if (sparkles) sparkles.update(t, amp, velX, velZ);
	};

	return { group, wave, physics, seed };
}

/**
 * Build Section Model 1: Gourmet Spiced Burger assembled layer by layer.
 * Base rests flush on the slate board at y = -0.31.
 */
export function burgerBuild(mats, { flag = true, seed = 5 } = {}) {
	const group = new THREE.Group();
	const BASE_Y = -0.31;

	// Layer 1: Toasted brioche bottom bun + creamy house sauce spread
	const bottomBun = F.burgerBunBottom(mats, { radius: 0.96, height: 0.26, seed });
	bottomBun.position.y = BASE_Y;

	// Layer 2: Flame-seared spiced beef patty
	const patty = F.burgerPatty(mats, { radius: 1.04, height: 0.30, seed: seed + 1 });
	patty.position.y = BASE_Y + 0.255;

	// Layer 3: Aged cheddar slice (slightly wider so golden melted corners frame the patty)
	const cheese = F.burgerCheese(mats, { halfSize: 1.0, pattyR: 1.04, drape: 0.26, seed: seed + 2 });
	cheese.position.y = BASE_Y + 0.545;

	// Layer 4a: Crisp ruffled lettuce collar
	const lettuce = F.burgerLettuce(mats, { radius: 1.14, seed: seed + 3 });
	lettuce.position.y = BASE_Y + 0.585;

	// Layer 4b: Two overlapping heirloom tomato slices peeking visibly above the lettuce
	const tomatoes = new THREE.Group();
	const t1 = F.burgerTomato(mats, { radius: 0.60, height: 0.076, seed: seed + 4 });
	t1.position.set(-0.32, 0, 0.20);
	t1.rotation.set(0.04, 0.3, -0.05);
	const t2 = F.burgerTomato(mats, { radius: 0.59, height: 0.076, seed: seed + 5 });
	t2.position.set(0.32, 0.012, -0.14);
	t2.rotation.set(-0.04, 1.9, 0.05);
	tomatoes.add(t1, t2);
	tomatoes.position.y = BASE_Y + 0.658;

	// Layer 4c: Red onion rings + crinkle dill pickles
	const garnishes = new THREE.Group();
	const o1 = F.redOnion(mats, Math.PI * 1.75, 0.36, { layers: 2, seed: seed + 6 });
	o1.position.set(-0.26, 0.01, -0.18);
	o1.rotation.y = 0.6;
	const o2 = F.redOnion(mats, Math.PI * 1.6, 0.32, { layers: 2, seed: seed + 7 });
	o2.position.set(0.28, 0.02, 0.20);
	o2.rotation.y = 2.4;
	garnishes.add(o1, o2);

	const pickleSpots = [
		[-0.38, 0.28, 0.4],
		[0.38, -0.22, 1.8],
		[0.02, 0.04, 2.9],
	];
	pickleSpots.forEach(([px, pz, rot], i) => {
		const pk = F.burgerPickle(mats, { radius: 0.25, seed: seed + 8 + i });
		pk.position.set(px, 0.015 + i * 0.008, pz);
		pk.rotation.y = rot;
		garnishes.add(pk);
	});
	garnishes.position.y = BASE_Y + 0.73;

	// Layer 5: Glossy sesame-studded brioche crown
	const crown = F.burgerBunCrown(mats, { radius: 0.97, height: 0.50, seed: seed + 12 });
	crown.position.y = BASE_Y + 0.785;

	// Layer 6: Waving Ayesha flag skewer piercing the crown
	let pick;
	let wave = null;
	if (flag) {
		const fp = F.flagPick(mats, 2.05);
		pick = fp.group;
		wave = fp.wave;
	} else {
		pick = F.knotPick(mats, 1.75);
	}
	pick.position.set(0.04, BASE_Y + 0.12, 0.02);
	pick.rotation.z = -0.04;

	group.add(bottomBun, patty, cheese, lettuce, tomatoes, garnishes, crown, pick);
	return {
		group,
		parts: { bottomBun, patty, cheese, lettuce, tomatoes, garnishes, crown, pick },
		wave,
	};
}

/**
 * Build Section Model 2: Loaded Fries Box assembled with watertight kraft boat,
 * wall-clamped raining crinkle fries, molten cheddar, spiced bites, jalapeños,
 * and dual live-piped sauces on top.
 */
export function loadedFriesBuild(mats, { seed = 43, lite = false } = {}) {
	const group = new THREE.Group();
	const r = rng(seed);

	// Exact boat geometry dimensions shared with fry containment math
	const BW = 1.50;
	const BD = 1.06;
	const TW = 1.94;
	const TD = 1.44;
	const H_WALL = 0.56;
	const WALL_T = 0.048;
	const FLOOR_Y = 0.075;

	// Safe inner half-extents at height y (strictly inside parchment liner)
	const innerHalf = (y) => {
		const t = Math.max(0, Math.min(1, y / H_WALL));
		const hx = BW * 0.5 + (TW - BW) * 0.5 * t - WALL_T - 0.055;
		const hz = BD * 0.5 + (TD - BD) * 0.5 * t - WALL_T - 0.055;
		return [hx, hz];
	};

	// Watertight single-mesh trapezoidal kraft boat + fitted cream parchment liner
	const tray = F.kraftTray(mats, { bw: BW, bd: BD, tw: TW, td: TD, h: H_WALL, wallT: WALL_T });
	group.add(tray);

	// Sculpted golden crinkle-cut fries piled in 4 mounded tiers with strict wall-endpoint clamping
	const fries = [];
	const tiers = lite
		? [
				[0.18, 0.54, 0.34, 14],
				[0.36, 0.62, 0.40, 16],
				[0.54, 0.56, 0.36, 12],
				[0.68, 0.40, 0.26, 8],
			]
		: [
				[0.18, 0.56, 0.36, 20],
				[0.36, 0.64, 0.42, 22],
				[0.54, 0.58, 0.38, 16],
				[0.68, 0.42, 0.28, 10],
			];

	for (const [yBase, rx, rz, n] of tiers) {
		for (let i = 0; i < n; i++) {
			const len = 0.48 + r() * 0.22;
			const fry = F.crinkleFry(mats, { length: len, thickness: 0.088, seed: seed + fries.length });
			const a = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.45;
			const d = Math.sqrt(r());
			let x = Math.cos(a) * d * rx;
			let z = Math.sin(a) * d * rz;
			const moundLift = Math.max(0, 1 - (x * x) / 0.68 - (z * z) / 0.38) * 0.14;
			const y = Math.max(FLOOR_Y + 0.05, yBase + moundLift + (r() - 0.5) * 0.04);

			const yaw = r() * Math.PI * 2;
			const pitch = (r() - 0.5) * 0.34;
			const roll = (r() - 0.5) * 0.32;

			// Clamp fry center so neither endpoint can protrude through the flared kraft walls
			const dx = Math.cos(yaw) * Math.cos(pitch) * (len * 0.5);
			const dy = Math.sin(pitch) * (len * 0.5);
			const dz = -Math.sin(yaw) * Math.cos(pitch) * (len * 0.5);
			for (const sgn of [-1, 1]) {
				const ex = x + sgn * dx;
				const ey = y + sgn * dy;
				const ez = z + sgn * dz;
				if (ey < H_WALL + 0.06) {
					const [hx, hz] = innerHalf(Math.max(FLOOR_Y, ey));
					if (Math.abs(ex) > hx) x -= Math.sign(ex) * (Math.abs(ex) - hx);
					if (Math.abs(ez) > hz) z -= Math.sign(ez) * (Math.abs(ez) - hz);
				}
			}

			fry.position.set(x, y, z);
			fry.rotation.set(roll, yaw, pitch);
			fry.userData.rest = fry.position.clone();
			fry.userData.restRot = fry.rotation.clone();
			fry.userData.spin = new THREE.Vector3((r() - 0.5) * 6, (r() - 0.5) * 6, (r() - 0.5) * 4);
			fries.push(fry);
			group.add(fry);
		}
	}
	const totalFries = Math.max(1, fries.length);
	fries.forEach((f, idx) => {
		f.userData.delay = idx / totalFries;
	});

	// Smooth mound heightfield hugging the fries crown strictly inside the rim
	const H = (x, z) => {
		const nx = x / 0.78;
		const nz = z / 0.56;
		const r2 = nx * nx + nz * nz;
		const dome = 0.80 - r2 * 0.24;
		const ridge = 0.026 * Math.sin(x * 5 + seed) * Math.cos(z * 5);
		return Math.max(0.52, dome + ridge);
	};

	// Melted cheddar blanket sized cleanly within the top inner rim (max X = 0.80 < 0.92, max Z = 0.58 < 0.67)
	const cheese = F.meltBlanket(mats, H, { R: 0.76, flatR: 0.60, flatY: 1.06, seed: seed + 3 });
	cheese.scale.set(1.06, 1, 0.76);
	cheese.userData.baseY = 0.02;
	group.add(cheese);

	// Spiced glazed bites + crisp green jalapeño rings resting on the cheese crown
	const toppings = [];
	const biteCount = lite ? 7 : 11;
	for (let i = 0; i < biteCount; i++) {
		const a = (i / biteCount) * Math.PI * 2 + r() * 0.45;
		const d = 0.18 + r() * 0.52;
		const x = Math.cos(a) * d * 0.68;
		const z = Math.sin(a) * d * 0.46;
		const bite = F.stewChunk(mats, seed + 20 + i, 0.11 + r() * 0.022);
		bite.position.set(x, H(x, z) + 0.055, z);
		bite.rotation.set(r() * 2, r() * 6, r() * 2);
		bite.userData.rest = bite.position.clone();
		bite.userData.restRot = bite.rotation.clone();
		toppings.push(bite);
		group.add(bite);
	}

	const jalaCount = lite ? 4 : 6;
	for (let i = 0; i < jalaCount; i++) {
		const a = (i / jalaCount) * Math.PI * 2 + 0.5 + r() * 0.35;
		const d = 0.24 + r() * 0.46;
		const x = Math.cos(a) * d * 0.66;
		const z = Math.sin(a) * d * 0.44;
		const ring = F.jalapenoRing(mats, { radius: 0.10, seed: seed + 40 + i });
		ring.position.set(x, H(x, z) + 0.068, z);
		ring.rotation.set((r() - 0.5) * 0.3, r() * 6, (r() - 0.5) * 0.3);
		ring.userData.rest = ring.position.clone();
		ring.userData.restRot = ring.rotation.clone();
		toppings.push(ring);
		group.add(ring);
	}

	// Dual bold live-piped sauces clearly visible above the cheese & toppings
	const whiteSauce = F.drizzle(mats, mats.aioli, {
		width: 1.24,
		depth: 0.76,
		turns: 6,
		height: (x, z) => H(x, z) + 0.075,
		radius: 0.030,
		seed: seed + 60,
	});
	whiteSauce.rotation.y = 0.14;
	group.add(whiteSauce);

	const amberSauce = F.drizzle(mats, mats.amberSauce, {
		width: 1.20,
		depth: 0.74,
		turns: 6,
		height: (x, z) => H(x, z) + 0.105,
		radius: 0.028,
		seed: seed + 61,
	});
	amberSauce.rotation.y = -0.18;
	group.add(amberSauce);

	// Fresh chopped dhania / parsley scatter on top
	const herbs = F.sprinkle(
		F.parsleyGeo(1.05),
		mats.parsley,
		lite ? 24 : 44,
		(x, z) => H(x, z) + 0.12,
		{ rx: 0.62, rz: 0.42, seed: seed + 70 }
	);
	group.add(herbs);

	// Two mini wooden takeaway forks planted into the crown
	const forks = [];
	for (const s of [-1, 1]) {
		const f = F.woodFork(mats);
		f.position.set(s * 0.50, 1.12, -0.12 * s);
		f.rotation.set(-0.85, s * 0.45, s * 0.28);
		f.userData.restY = f.position.y;
		forks.push(f);
		group.add(f);
	}

	return {
		group,
		tray,
		fries,
		cheese,
		toppings,
		sauces: { white: whiteSauce, amber: amberSauce },
		herbs,
		forks,
	};
}

/** Scales first, then centers any dish group at exact (0, 0, 0) for footer rain physics. */
function packRainTreat(group, { scale = 1, rad = 0.64, mass = 1.0 } = {}) {
	const holder = new THREE.Group();
	group.scale.multiplyScalar(scale);
	group.updateMatrixWorld(true);
	const box = new THREE.Box3().setFromObject(group);
	const center = new THREE.Vector3();
	box.getCenter(center);
	group.position.sub(center);
	holder.add(group);
	return { group: holder, rad, mass };
}

/**
 * Full 100% Halal Ayesha Footer Rain Assortment:
 * Crispy Samosas, Glazed Masala Wings, Spiced Drumsticks, Mini Ayesha Burgers,
 * Flaky Butter Croissants, Swirled Cinnamon Rolls & Vanilla/Chocolate Glazed Donuts.
 */
export function ayeshaRainTreats(mats) {
	// Compact flagless Ayesha burger: remove pick completely so Box3 centers on the burger itself
	const makeRainBurger = (seed) => {
		const b = burgerBuild(mats, { flag: false, seed });
		b.group.remove(b.parts.pick);
		if (b.parts.cheese.morphTargetInfluences) {
			b.parts.cheese.morphTargetInfluences[0] = 1;
		}
		return packRainTreat(b.group, { scale: 0.62, rad: 0.72, mass: 1.35 });
	};

	return [
		packRainTreat(F.samosa(mats, { size: 0.52, seed: 61 }), { scale: 1.75, rad: 0.60, mass: 0.78 }),
		packRainTreat(F.chickenWing(mats, { size: 1.08, seed: 62 }), { scale: 1.65, rad: 0.62, mass: 0.92 }),
		packRainTreat(F.chickenDrumstick(mats, { size: 1.08, seed: 63 }), { scale: 1.72, rad: 0.64, mass: 1.05 }),
		makeRainBurger(64),
		packRainTreat(F.croissant(mats, { size: 1.06, seed: 65 }), { scale: 1.78, rad: 0.64, mass: 0.72 }),
		packRainTreat(F.cinnamonRoll(mats, { radius: 0.30, height: 0.22, seed: 66 }), { scale: 1.85, rad: 0.62, mass: 0.95 }),
		packRainTreat(F.glazedDonut(mats, { flavor: 'vanilla', R: 0.25, tube: 0.105, seed: 67 }), { scale: 1.75, rad: 0.62, mass: 0.85 }),
		packRainTreat(F.glazedDonut(mats, { flavor: 'chocolate', R: 0.24, tube: 0.10, seed: 68 }), { scale: 1.75, rad: 0.60, mass: 0.85 }),
	];
}