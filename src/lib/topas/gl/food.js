/**
 * Ingrédients 3D sculptés en code (aucun modèle à télécharger).
 * Unité : rayon d'une tranche de pain ≈ 1. Axe Y vers le haut.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, noise3, rng, smoothstep, lerp } from '@/lib/topas/gl/noise';
import * as T from '@/lib/topas/gl/textures';
import { loadDishModels } from '@/lib/topas/gl/models';

const C = (h) => new THREE.Color(h);

/* ---------------------------------------------------------------------------
   Matériaux partagés
   ------------------------------------------------------------------------ */
export async function createMaterials(data) {
	const crust = T.crust();
	const crumb = T.crumb();
	const slate = T.slate();
	const cheeseT = T.cheese();
	const lemonT = T.lemon();
	const rindT = T.rind();
	const fiberT = T.fiber();
	const chorizoT = T.chorizo();
	const pasteT = T.paste();
	const wood = T.wood();
	const flagTex = await T.flag(data.logo);
	const flagBack = flagTex.clone();
	flagBack.wrapS = THREE.RepeatWrapping;
	flagBack.repeat.x = -1;
	flagBack.needsUpdate = true;
	const shadowTex = T.shadow();
	const juiceLabelTex = T.juiceLabel();
	const coffeeSleeveT = T.coffeeSleeve();
	const models = await loadDishModels();

	const phys = (o) => new THREE.MeshPhysicalMaterial(o);
	const cheeseO = {
		color: C('#F3CF6A'),
		map: cheeseT.map,
		bumpMap: cheeseT.bump,
		bumpScale: 1.4,
		roughness: 0.32,
		roughnessMap: cheeseT.rough,
		clearcoat: 1,
		clearcoatRoughness: 0.14,
		sheen: 0.25,
		sheenColor: C('#FFF0B8'),
		emissive: C('#5C3800'),
		emissiveIntensity: 0.08,
	};

	return {
		crust: new THREE.MeshStandardMaterial({ map: crust.map, bumpMap: crust.bump, bumpScale: 1.6, roughness: 0.62 }),
		crumb: new THREE.MeshStandardMaterial({ map: crumb.map, bumpMap: crumb.bump, bumpScale: 5, roughness: 0.92 }),
		cheese: phys(cheeseO),
		pepper: new THREE.MeshStandardMaterial({ color: C('#1E1712'), roughness: 0.85 }),
		// Nappe à deux couches : seule la face du dessous projette l'ombre (sinon auto-ombrage).
		cheeseDS: phys({ ...cheeseO, side: THREE.DoubleSide, shadowSide: THREE.FrontSide }),
		cheeseBlanket: phys({ ...cheeseO, side: THREE.DoubleSide, shadowSide: THREE.BackSide }),
		veg: phys({ vertexColors: true, roughness: 0.32, clearcoat: 0.85, clearcoatRoughness: 0.18 }),
		onion: phys({ vertexColors: true, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.4, sheenColor: C('#FFFFFF'), emissive: C('#FFF4E2'), emissiveIntensity: 0.02 }),
		glossy: phys({ vertexColors: true, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12 }),
		// Pomme de terre rôtie : surface grenue, légèrement huileuse.
		potato: phys({ vertexColors: true, roughness: 0.6, clearcoat: 0.3, clearcoatRoughness: 0.45 }),
		matte: phys({ vertexColors: true, roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.4 }),
		cocktail: phys({ color: C('#F29A80'), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1, emissive: C('#5A1400'), emissiveIntensity: 0.08 }),
		aioli: phys({ color: C('#FBF7EE'), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06 }),
		herb: new THREE.MeshStandardMaterial({ color: C('#3C8A27'), roughness: 0.5, side: THREE.DoubleSide }),
		parsley: phys({ color: C('#348F24'), roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.3, sheen: 0.4, sheenColor: C('#B8E07A'), side: THREE.DoubleSide }),
		flake: phys({ color: C('#FFFFFF'), vertexColors: true, bumpMap: fiberT, bumpScale: 3, roughness: 0.6, clearcoat: 0.28, clearcoatRoughness: 0.42, sheen: 0.35, sheenColor: C('#FFE6D0') }),
		// Citron : pulpe juteuse (reflet vif, fausse translucidité par émission), écorce piquetée.
		lemonFlesh: phys({ map: lemonT.map, bumpMap: lemonT.bump, bumpScale: 2.2, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12, emissive: C('#FFFFFF'), emissiveMap: lemonT.map, emissiveIntensity: 0.16 }),
		lemonRind: phys({ map: rindT.map, bumpMap: rindT.bump, bumpScale: 2, roughness: 0.36, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
		bits: new THREE.MeshStandardMaterial({ color: C('#FFFFFF'), roughness: 0.9 }),
		dust: new THREE.MeshStandardMaterial({ color: C('#C2401C'), roughness: 0.8 }),
		dice: phys({ color: C('#FFFFFF'), roughness: 0.25, clearcoat: 1 }),
		crispy: new THREE.MeshStandardMaterial({ color: C('#B9772F'), roughness: 0.55 }),
		redOnion: phys({ vertexColors: true, roughness: 0.26, clearcoat: 0.9, clearcoatRoughness: 0.12, sheen: 0.15, sheenColor: C('#FFD6EE') }),
		olive: phys({ color: C('#2A2B1C'), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }),
		pimento: phys({ color: C('#C81E14'), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, emissive: C('#5A0600'), emissiveIntensity: 0.2 }),
		chorizoCut: phys({ map: chorizoT.map, bumpMap: chorizoT.bump, bumpScale: 2, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
		chorizoSkin: phys({ color: C('#6A170F'), bumpMap: fiberT, bumpScale: 1.5, roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
		paste: phys({ map: pasteT.map, bumpMap: pasteT.bump, bumpScale: 2.5, roughness: 0.55, sheen: 0.3, sheenColor: C('#FFF3C8') }),
		pasteRind: new THREE.MeshStandardMaterial({ color: C('#A8601F'), bumpMap: crust.bump, bumpScale: 1.6, roughness: 0.85 }),
		bamboo: new THREE.MeshStandardMaterial({ map: wood.map, bumpMap: wood.bump, bumpScale: 1.5, roughness: 0.6 }),
		flag: new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.75, side: THREE.FrontSide }),
		flagBack: new THREE.MeshStandardMaterial({ map: flagBack, roughness: 0.75, side: THREE.BackSide }),
		// Fonte émaillée : brillance irrégulière et léger grain.
		pot: phys({ color: C('#1C1B1E'), roughness: 0.75, roughnessMap: slate.bump, bumpMap: slate.bump, bumpScale: 0.4, clearcoat: 0.55, clearcoatRoughness: 0.28, side: THREE.DoubleSide }),
		slate: new THREE.MeshStandardMaterial({ map: slate.map, bumpMap: slate.bump, bumpScale: 2, roughness: 1.05, roughnessMap: slate.bump }),
		glass: phys({ color: C('#FFFFFF'), roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.6, specularIntensity: 1, depthWrite: false, side: THREE.DoubleSide }),
		beer: phys({ color: C('#E8901A'), roughness: 0.05, clearcoat: 1, emissive: C('#B35500'), emissiveIntensity: 0.55 }),
		foam: phys({ color: C('#FFF8EA'), roughness: 0.7, sheen: 1, sheenRoughness: 0.5, sheenColor: C('#FFFFFF') }),
		bubble: new THREE.MeshBasicMaterial({ color: C('#FFF3CF'), transparent: true, opacity: 0.7 }),
		wine: phys({ color: C('#7E0B26'), roughness: 0.06, clearcoat: 0.6, clearcoatRoughness: 0.04, envMapIntensity: 0.55, emissive: C('#4A0414'), emissiveIntensity: 0.7 }),
		spark: new THREE.MeshBasicMaterial({ color: C('#EFEFE3') }),
		shadow: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }),
		// Kenyan Ugali Bowl PBR materials (calibrated for studio lighting against the crimson hero)
		ugali: phys({
			color: C('#F7F1E1'),
			bumpMap: crumb.bump,
			bumpScale: 0.45,
			roughness: 0.76,
			metalness: 0,
			clearcoat: 0.08,
			clearcoatRoughness: 0.55,
			sheen: 0.3,
			sheenRoughness: 0.7,
			sheenColor: C('#FFFDF4'),
			emissive: C('#5A4D36'),
			emissiveIntensity: 0.16,
		}),
		bowl: phys({
			color: C('#543E35'),
			bumpMap: slate.bump,
			bumpScale: 0.55,
			roughness: 0.36,
			metalness: 0,
			clearcoat: 0.65,
			clearcoatRoughness: 0.22,
			sheen: 0.15,
			sheenColor: C('#B88B72'),
			emissive: C('#261710'),
			emissiveIntensity: 0.22,
			side: THREE.DoubleSide,
		}),
		stewGravy: phys({
			color: C('#9A2F14'),
			bumpMap: cheeseT.bump,
			bumpScale: 0.35,
			roughness: 0.14,
			metalness: 0,
			clearcoat: 1,
			clearcoatRoughness: 0.06,
			emissive: C('#521204'),
			emissiveIntensity: 0.24,
			side: THREE.DoubleSide,
		}),
		sukuma: phys({
			color: C('#2E6F24'),
			bumpMap: fiberT,
			bumpScale: 1.6,
			roughness: 0.32,
			metalness: 0,
			clearcoat: 0.65,
			clearcoatRoughness: 0.16,
			sheen: 0.35,
			sheenColor: C('#8FD45E'),
			emissive: C('#12300C'),
			emissiveIntensity: 0.18,
			side: THREE.DoubleSide,
		}),
		// White base so InstancedMesh.setColorAt() tints tomatoes without double-multiplying.
		tomato: phys({
			color: C('#FFFFFF'),
			roughness: 0.18,
			clearcoat: 1,
			clearcoatRoughness: 0.06,
			emissive: C('#4A0700'),
			emissiveIntensity: 0.12,
		}),

		// Creamy peach-pink burger / spicy mayo drizzle + loaded-fries fallbacks
		pinkSauce: phys({
			color: C('#F6AE92'),
			roughness: 0.16,
			metalness: 0,
			clearcoat: 1,
			clearcoatRoughness: 0.06,
			sheen: 0.25,
			sheenColor: C('#FFE6D6'),
			emissive: C('#6B2412'),
			emissiveIntensity: 0.1,
		}),
		kraft: phys({
			color: C('#B88B58'),
			bumpMap: crumb.bump,
			bumpScale: 0.4,
			roughness: 0.88,
			metalness: 0,
		}),
		kraftBoat: phys({
			vertexColors: true,
			bumpMap: crumb.bump,
			bumpScale: 0.38,
			roughness: 0.86,
			metalness: 0,
		}),
		friesGold: phys({
			color: C('#EAB740'),
			bumpMap: crust.bump,
			bumpScale: 1.2,
			roughness: 0.52,
			metalness: 0,
			clearcoat: 0.2,
			clearcoatRoughness: 0.3,
		}),

		cakeBlush: phys({
			color: C('#F4AFC0'),
			roughness: 0.42,
			clearcoat: 0.25,
			clearcoatRoughness: 0.3,
		}),
		cakeRose: phys({
			color: C('#E85A71'),
			roughness: 0.36,
			clearcoat: 0.35,
			clearcoatRoughness: 0.25,
		}),
		watermelonFlesh: phys({
			color: C('#E8263B'),
			roughness: 0.18,
			clearcoat: 1,
			clearcoatRoughness: 0.08,
			emissive: C('#4A060E'),
			emissiveIntensity: 0.12,
		}),
		watermelonRind: phys({
			color: C('#236B24'),
			roughness: 0.28,
			clearcoat: 0.7,
			clearcoatRoughness: 0.16,
		}),
		watermelonSeed: phys({
			color: C('#1A100D'),
			roughness: 0.12,
			clearcoat: 1,
			clearcoatRoughness: 0.05,
		}),
		// Gourmet Burger & Loaded Fries Build Materials (Warm Amber / Espresso Studio)
		brioche: phys({
			color: C('#C86D14'),
			bumpMap: crust.bump,
			bumpScale: 0.75,
			roughness: 0.34,
			metalness: 0,
			clearcoat: 0.58,
			clearcoatRoughness: 0.22,
			sheen: 0.22,
			sheenColor: C('#FFE1B0'),
		}),
		patty: phys({
			color: C('#462111'),
			bumpMap: crumb.bump,
			bumpScale: 4.2,
			roughness: 0.56,
			metalness: 0,
			clearcoat: 0.38,
			clearcoatRoughness: 0.34,
			sheen: 0.18,
			sheenColor: C('#8C4A2B'),
		}),
		sesame: phys({
			color: C('#F6E8C3'),
			roughness: 0.52,
			clearcoat: 0.25,
			clearcoatRoughness: 0.35,
		}),
		amberSauce: phys({
			color: C('#DF6B1B'),
			roughness: 0.14,
			metalness: 0,
			clearcoat: 1,
			clearcoatRoughness: 0.05,
			sheen: 0.25,
			sheenColor: C('#FFD7A8'),
			emissive: C('#6E2804'),
			emissiveIntensity: 0.14,
		}),
		// Warm Farm-Brown Egg & Baker's Magic Materials
		eggInner: new THREE.MeshStandardMaterial({
			color: C('#F7EFE2'),
			roughness: 0.86,
			metalness: 0,
			side: THREE.DoubleSide,
		}),
		eggYolk: phys({
			color: C('#F5A212'),
			roughness: 0.08,
			metalness: 0,
			clearcoat: 1,
			clearcoatRoughness: 0.04,
			sheen: 0.3,
			sheenColor: C('#FFE6A3'),
			emissive: C('#8C4600'),
			emissiveIntensity: 0.22,
		}),
		eggWhite: phys({
			color: C('#FFFDF7'),
			roughness: 0.1,
			metalness: 0,
			transparent: true,
			opacity: 0.72,
			clearcoat: 1,
			clearcoatRoughness: 0.05,
			depthWrite: false,
			side: THREE.DoubleSide,
		}),
		eggGoldMote: new THREE.MeshBasicMaterial({
			color: C('#FFD875'),
			transparent: true,
			opacity: 0.9,
			depthWrite: false,
		}),
		// Halal Cold-Pressed Juice Bottle & Artisanal Coffee Tumbler Materials
		juice: phys({
			color: C('#F59A18'),
			roughness: 0.08,
			metalness: 0,
			clearcoat: 1,
			clearcoatRoughness: 0.05,
			envMapIntensity: 0.8,
			emissive: C('#B85000'),
			emissiveIntensity: 0.42,
		}),
		juicePulp: new THREE.MeshBasicMaterial({
			color: C('#FFE6A3'),
			transparent: true,
			opacity: 0.72,
		}),
		juiceCap: phys({
			color: C('#3E1803'),
			roughness: 0.34,
			metalness: 0.25,
			clearcoat: 0.65,
			clearcoatRoughness: 0.22,
		}),
		juiceLabel: new THREE.MeshStandardMaterial({
			map: juiceLabelTex,
			roughness: 0.78,
			metalness: 0,
		}),
		tumblerCup: phys({
			color: C('#FAF6E8'),
			roughness: 0.42,
			metalness: 0,
			clearcoat: 0.28,
			clearcoatRoughness: 0.35,
			sheen: 0.2,
			sheenColor: C('#FFFDF7'),
		}),
		tumblerLid: phys({
			color: C('#2B1104'),
			roughness: 0.32,
			metalness: 0.05,
			clearcoat: 0.55,
			clearcoatRoughness: 0.24,
		}),
		tumblerSleeve: new THREE.MeshStandardMaterial({
			map: coffeeSleeveT.map,
			bumpMap: coffeeSleeveT.bump,
			bumpScale: 1.4,
			roughness: 0.88,
		}),
		condensation: phys({
			color: C('#FFFFFF'),
			roughness: 0.04,
			metalness: 0,
			transparent: true,
			opacity: 0.5,
			clearcoat: 1,
			clearcoatRoughness: 0.02,
			depthWrite: false,
		}),
		// Hero Cake-Theme Patisserie Orbit Materials (Donuts, Biscuits, Macarons & Strawberries)
		donutDough: phys({
			color: C('#D99646'),
			bumpMap: crumb.bump,
			bumpScale: 1.1,
			roughness: 0.76,
			metalness: 0,
			sheen: 0.18,
			sheenColor: C('#F7D9A8'),
		}),
		vanillaGlaze: phys({
			color: C('#FFF6E6'),
			roughness: 0.14,
			metalness: 0,
			clearcoat: 1,
			clearcoatRoughness: 0.06,
			sheen: 0.25,
			sheenColor: C('#FFFFFF'),
		}),
		chocoGlaze: phys({
			color: C('#3B1A0A'),
			roughness: 0.12,
			metalness: 0.04,
			clearcoat: 1,
			clearcoatRoughness: 0.05,
			sheen: 0.2,
			sheenColor: C('#6B381B'),
		}),
		chocoChip: phys({
			color: C('#2B1206'),
			roughness: 0.28,
			clearcoat: 0.7,
			clearcoatRoughness: 0.18,
		}),
		sprinkleMat: phys({
			color: C('#FFFFFF'),
			roughness: 0.22,
			clearcoat: 0.9,
			clearcoatRoughness: 0.1,
		}),
		strawberryMat: phys({
			color: C('#D61D2E'),
			bumpMap: rindT.bump,
			bumpScale: 1.5,
			roughness: 0.2,
			clearcoat: 1,
			clearcoatRoughness: 0.08,
			emissive: C('#4A050C'),
			emissiveIntensity: 0.14,
		}),
		// Footer Rain: Samosa, Glazed Masala Wing, Spiced Drumstick, Croissant & Cinnamon Roll
		pastryGold: phys({
			vertexColors: true,
			bumpMap: crust.bump,
			bumpScale: 1.35,
			roughness: 0.42,
			metalness: 0,
			clearcoat: 0.42,
			clearcoatRoughness: 0.28,
			sheen: 0.24,
			sheenColor: C('#FFE4B0'),
		}),
		wingGlaze: phys({
			vertexColors: true,
			bumpMap: crumb.bump,
			bumpScale: 2.1,
			roughness: 0.22,
			metalness: 0,
			clearcoat: 0.92,
			clearcoatRoughness: 0.1,
			sheen: 0.22,
			sheenColor: C('#FFB97A'),
			emissive: C('#4E1604'),
			emissiveIntensity: 0.12,
		}),
		crispyCrust: phys({
			vertexColors: true,
			bumpMap: crumb.bump,
			bumpScale: 3.4,
			roughness: 0.56,
			metalness: 0,
			clearcoat: 0.28,
			clearcoatRoughness: 0.34,
			sheen: 0.18,
			sheenColor: C('#F0B36B'),
		}),
		models,
	};
}

/* ---------------------------------------------------------------------------
   Utilitaires géométrie
   ------------------------------------------------------------------------ */
function eachVertex(geo, fn) {
	const p = geo.attributes.position;
	const v = new THREE.Vector3();
	for (let i = 0; i < p.count; i++) {
		v.fromBufferAttribute(p, i);
		fn(v, i);
		p.setXYZ(i, v.x, v.y, v.z);
	}
	p.needsUpdate = true;
}

function paintVertices(geo, fn) {
	const p = geo.attributes.position;
	const colors = new Float32Array(p.count * 3);
	const v = new THREE.Vector3();
	const c = new THREE.Color();
	for (let i = 0; i < p.count; i++) {
		v.fromBufferAttribute(p, i);
		fn(v, c, i);
		colors[i * 3] = c.r;
		colors[i * 3 + 1] = c.g;
		colors[i * 3 + 2] = c.b;
	}
	geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/** UV planaires (vue de dessus) d'après un tableau de positions, échelle `size`. */
function planarUV(geo, pos, size) {
	const n = pos.length / 3;
	const uv = new Float32Array(n * 2);
	for (let i = 0; i < n; i++) {
		uv[i * 2] = pos[i * 3] / size + 0.5;
		uv[i * 2 + 1] = pos[i * 3 + 2] / size + 0.5;
	}
	geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Fusionne les sommets (supprime coutures et facettes) avant de sculpter. */
function smooth(geo) {
	geo.deleteAttribute('normal');
	geo.deleteAttribute('uv');
	return mergeVertices(geo, 1e-4);
}

function mesh(geo, mat, cast = true) {
	const m = new THREE.Mesh(geo, mat);
	m.castShadow = cast;
	return m;
}

/* ---------------------------------------------------------------------------
   Pain (tranche de baguette) : croûte + mie + bords arrondis
   ------------------------------------------------------------------------ */
export const BREAD = { h: 0.62, squash: 1.12, top: 0.31 };

/** Contour de la tranche (rayon selon l'angle) : partagé par le pain et sa raclette. */
export function breadRadius(seed = 1) {
	const s = seed * 3.7;
	return (th) => 1 + 0.05 * noise3(Math.cos(th) * 1.2 + s, Math.sin(th) * 1.2, s) + 0.018 * noise3(Math.cos(th) * 4, Math.sin(th) * 4, s + 5);
}

/**
 * Profil de la tranche dans le plan (rayon, hauteur) pour un angle donné : dessus bombé,
 * épaule arrondie, puis flanc. Retourne une fonction at(s) → { r, y, nr, ny, len } le long
 * de l'abscisse curviligne s (0 = centre du dessus).
 */
function breadProfile(R, th) {
	const h = BREAD.h;
	const Rt = R(th);
	const pts = [];
	for (let i = 0; i <= 28; i++) {
		const rho = i / 28;
		const e = smoothstep(0.78, 1, rho);
		pts.push([rho * Rt * (1 - 0.07 * e ** 1.5), 0.5 * h + 0.04 * (1 - rho * rho) - 0.05 * h * e * e]);
	}
	for (let i = 1; i <= 24; i++) {
		const t = 1 - (i / 24) * 0.9;
		const rt = smoothstep(0.8, 1, t);
		const rb = smoothstep(0.16, 0, t);
		const y = t - 0.5;
		pts.push([Rt * (1 + 0.03 * (1 - (2 * y) ** 2)) * (1 - 0.07 * rt ** 1.5 - 0.045 * rb ** 1.5), y * h - 0.05 * h * rt * rt + 0.03 * h * rb * rb]);
	}
	const acc = [0];
	for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
	const topLen = acc[28];
	const at = (sv) => {
		let i = 1;
		while (i < pts.length - 1 && acc[i] < sv) i++;
		const k = Math.min(1, Math.max(0, (sv - acc[i - 1]) / (acc[i] - acc[i - 1] || 1)));
		const r = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k;
		const y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k;
		const tx = pts[i][0] - pts[i - 1][0];
		const ty = pts[i][1] - pts[i - 1][1];
		const l = Math.hypot(tx, ty) || 1;
		return { r, y, nr: -ty / l, ny: tx / l };
	};
	return { at, topLen };
}

export function breadGeometry(seed = 1) {
	const h = BREAD.h;
	const s = seed * 3.7;
	const R = breadRadius(seed);

	const side = new THREE.CylinderGeometry(1, 1, 1, 128, 14, true);
	eachVertex(side, (v) => {
		const th = Math.atan2(v.z, v.x);
		const t = v.y + 0.5;
		const rt = smoothstep(0.8, 1, t);
		const rb = smoothstep(0.16, 0, t);
		const crustN = 0.014 * fbm(v.x * 3 + s, v.y * 5, v.z * 3, 4) * (1 - rt) * (1 - rb);
		const rad = R(th) * (1 + 0.03 * (1 - (2 * v.y) ** 2)) * (1 - 0.07 * rt ** 1.5 - 0.045 * rb ** 1.5) + crustN;
		const y = v.y * h - 0.05 * h * rt * rt + 0.03 * h * rb * rb;
		v.set(Math.cos(th) * rad, y, Math.sin(th) * rad);
	});

	const cap = (top) => {
		const g = new THREE.RingGeometry(0, 1, 128, top ? 22 : 6);
		g.rotateX(top ? -Math.PI / 2 : Math.PI / 2);
		eachVertex(g, (v) => {
			const rho = Math.min(1, Math.hypot(v.x, v.z));
			const th = Math.atan2(v.z, v.x);
			const e = smoothstep(0.78, 1, rho);
			let rad, y;
			if (top) {
				rad = rho * R(th) * (1 - 0.07 * e ** 1.5);
				const pores = 0.016 * fbm(v.x * 4 + s, v.z * 4, s, 4) * (1 - e);
				y = 0.5 * h + 0.04 * (1 - rho * rho) - 0.05 * h * e * e + pores;
			} else {
				rad = rho * R(th) * (1 - 0.045 * e ** 1.5);
				y = -0.5 * h + 0.03 * h * e * e;
			}
			v.set(Math.cos(th) * rad, y, Math.sin(th) * rad);
		});
		return g;
	};

	const parts = [side, cap(true), cap(false)];
	parts.forEach((g) => {
		g.scale(BREAD.squash, 1, 1);
		g.computeVertexNormals();
	});
	return mergeGeometries(parts, true);
}

export function bread(mats, seed = 1) {
	return mesh(breadGeometry(seed), [mats.crust, mats.crumb, mats.crust]);
}

/* ---------------------------------------------------------------------------
   Raclette : tranche qui fond et coule sur les bords (morph target « fonte »)
   ------------------------------------------------------------------------ */
export function cheeseGeometry({ radius = 1.1, edge = 0.86, sag = 1.25, seed = 2, squash = BREAD.squash, dome = 0.05, hug = 0.5 } = {}) {
	const geo = new THREE.SphereGeometry(1, 192, 64);
	const pos = geo.attributes.position;
	const flat = new Float32Array(pos.count * 3);
	const melt = new Float32Array(pos.count * 3);
	const v = new THREE.Vector3();
	for (let i = 0; i < pos.count; i++) {
		v.fromBufferAttribute(pos, i);
		const th = Math.atan2(v.z, v.x);
		const d = Math.hypot(v.x, v.z);
		const thick = Math.sign(v.y) * Math.abs(v.y) ** 0.42 * 0.045;
		const sq = 1 + 0.06 * Math.cos(th * 4);
		flat[i * 3] = Math.cos(th) * d * radius * 0.92 * sq * squash;
		flat[i * 3 + 1] = thick + 0.01 * noise3(v.x * 3, v.z * 3, seed);
		flat[i * 3 + 2] = Math.sin(th) * d * radius * 0.92 * sq;
		const r = d * radius * 1.06;
		const over = Math.max(0, r - edge);
		const lobe = smoothstep(-0.35, 0.55, noise3(Math.cos(th) * 1.1 + seed, Math.sin(th) * 1.1, seed));
		const droop = Math.min(0.26, over ** 1.1 * sag * (0.45 + 0.9 * lobe));
		const rr = r - over * hug + droop * 0.12;
		melt[i * 3] = Math.cos(th) * rr * squash;
		melt[i * 3 + 1] = thick * (1 - over * 0.8) + dome * (1 - Math.min(1, r * r)) - droop + 0.012 * fbm(v.x * 5, v.z * 5, seed, 3);
		melt[i * 3 + 2] = Math.sin(th) * rr;
	}
	pos.array.set(flat);
	pos.needsUpdate = true;
	geo.morphAttributes.position = [new THREE.BufferAttribute(melt, 3)];
	const welded = smooth(geo);
	planarUV(welded, welded.attributes.position.array, 2.6);
	welded.computeVertexNormals();
	const tmp = new THREE.BufferGeometry();
	tmp.setIndex(welded.index);
	tmp.setAttribute('position', welded.morphAttributes.position[0].clone());
	tmp.computeVertexNormals();
	welded.morphAttributes.normal = [tmp.attributes.normal.clone()];
	tmp.dispose();
	geo.dispose();
	return welded;
}

export function cheese(mats, opts = {}) {
	const m = mesh(cheeseGeometry(opts), mats.cheese);
	m.morphTargetInfluences = [1];
	return m;
}

/**
 * Raclette posée sur une tranche : la nappe suit exactement le profil du pain
 * (dessus, épaule, flanc) et coule uniformément d'environ `drape` le long de la croûte.
 * Morph target 0 : tranche à plat → fondue. Repère : celui du pain (origine au centre).
 */
export function breadCheeseGeometry(seed = 1, { drape = 0.17, wave = 0.03, cover = 0.92 } = {}) {
	const R = breadRadius(seed);
	const NT = 144;
	const NS = 40;
	const ring = NS + 1;
	const count = (NT + 1) * ring * 2;
	const flat = new Float32Array(count * 3);
	const melt = new Float32Array(count * 3);
	const topY = BREAD.h / 2 + 0.04;
	const rd = rng(seed * 5 + 2);
	const tongues = Array.from({ length: 6 }, (_, k) => ({ a: (k / 6) * Math.PI * 2 + rd() * 0.8, w: 0.16 + rd() * 0.16, l: 0.05 + rd() * 0.12 }));
	const dripAt = (th) => {
		let m = 0;
		for (const t of tongues) {
			const d = Math.atan2(Math.sin(th - t.a), Math.cos(th - t.a)) / t.w;
			if (Math.abs(d) < 1) m = Math.max(m, t.l * Math.sqrt(1 - d * d));
		}
		return m;
	};
	for (let i = 0; i <= NT; i++) {
		const th = (i / NT) * Math.PI * 2;
		const prof = breadProfile(R, th);
		const dl = dripAt(th);
		const drip = dl / 0.17;
		const len = prof.topLen + drape + wave * noise3(Math.cos(th) * 1.4 + seed, Math.sin(th) * 1.4, seed + 9) + dl;
		const cx = Math.cos(th);
		const cz = Math.sin(th);
		for (let j = 0; j <= NS; j++) {
			const u = j / NS;
			const thick = 0.05 * (1 - u ** 3) + 0.012 + drip * 0.018 * smoothstep(0.78, 0.97, u);
			const p = prof.at(u * len);
			for (let layer = 0; layer < 2; layer++) {
				const off = layer === 0 ? 0.022 + thick : 0.022;
				const k = ((layer * (NT + 1) + i) * ring + j) * 3;
				const r = p.r + p.nr * off;
				const y = p.y + p.ny * off;
				melt[k] = cx * r * BREAD.squash;
				melt[k + 1] = y;
				melt[k + 2] = cz * r;
				const rf = u * R(th) * cover;
				flat[k] = cx * rf * BREAD.squash;
				flat[k + 1] = topY + 0.03 + (layer === 0 ? thick : 0);
				flat[k + 2] = cz * rf;
			}
		}
	}
	const index = [];
	const v = (layer, i, j) => (layer * (NT + 1) + i) * ring + j;
	for (let i = 0; i < NT; i++) {
		for (let j = 0; j < NS; j++) {
			index.push(v(0, i, j), v(0, i, j + 1), v(0, i + 1, j), v(0, i + 1, j), v(0, i, j + 1), v(0, i + 1, j + 1));
			index.push(v(1, i, j), v(1, i + 1, j), v(1, i, j + 1), v(1, i + 1, j), v(1, i + 1, j + 1), v(1, i, j + 1));
		}
		index.push(v(0, i, NS), v(1, i, NS), v(0, i + 1, NS), v(0, i + 1, NS), v(1, i, NS), v(1, i + 1, NS));
	}
	const geo = new THREE.BufferGeometry();
	geo.setIndex(index);
	geo.setAttribute('position', new THREE.BufferAttribute(flat, 3));
	planarUV(geo, melt, 2.8);
	geo.computeVertexNormals();
	const tmp = new THREE.BufferGeometry();
	tmp.setIndex(index);
	tmp.setAttribute('position', new THREE.BufferAttribute(melt.slice(), 3));
	tmp.computeVertexNormals();
	geo.morphAttributes.position = [new THREE.BufferAttribute(melt, 3)];
	geo.morphAttributes.normal = [tmp.attributes.normal.clone()];
	tmp.dispose();
	return geo;
}

export function breadCheese(mats, seed = 1, opts = {}) {
	const m = mesh(breadCheeseGeometry(seed, opts), mats.cheeseDS);
	m.morphTargetInfluences = [1];
	return m;
}

/** Poivre moulu sur le fromage (petits éclats). */
export function pepper(mats, count = 46, radius = 0.6, seed = 3) {
	const geo = new THREE.IcosahedronGeometry(0.014, 0);
	const im = new THREE.InstancedMesh(geo, mats.pepper, count);
	const r = rng(seed);
	const m4 = new THREE.Matrix4();
	const q = new THREE.Quaternion();
	for (let i = 0; i < count; i++) {
		const a = r() * Math.PI * 2;
		const d = Math.sqrt(r()) * radius;
		q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3));
		const s = 0.6 + r() * 1.2;
		m4.compose(new THREE.Vector3(Math.cos(a) * d * BREAD.squash, 0, Math.sin(a) * d), q, new THREE.Vector3(s, s * 0.5, s));
		im.setMatrixAt(i, m4);
	}
	return im;
}

/* ---------------------------------------------------------------------------
   Légumes
   ------------------------------------------------------------------------ */
export function cornichon(mats, seed = 4) {
	const geo = smooth(new THREE.SphereGeometry(1, 72, 40));
	const L = 0.56;
	const warts = [];
	eachVertex(geo, (v) => {
		const n = v.clone();
		const w = smoothstep(0.58, 0.86, noise3(v.x * 9 + seed, v.y * 9, v.z * 9));
		warts.push(w);
		const rib = noise3(Math.atan2(v.y, v.x) * 2, v.z * 3, seed) * 0.025;
		const taper = 1 - 0.24 * Math.abs(v.z) ** 2.2;
		const k = 1 + w * 0.085 + rib;
		v.set(n.x * 0.18 * taper * k, n.y * 0.155 * taper * k, n.z * L);
		v.x += 0.1 * (n.z ** 2);
	});
	geo.computeVertexNormals();
	const dark = C('#2C4509');
	const mid = C('#567318');
	const light = C('#8FA53E');
	const tipC = C('#B9C46E');
	const endC = C('#8E9A3C');
	let i = 0;
	paintVertices(geo, (v, c) => {
		const stripe = noise3(Math.atan2(v.y, v.x) * 1.5, v.z * 2, seed + 2) * 0.5 + 0.5;
		c.copy(dark).lerp(mid, stripe);
		c.lerp(light, smoothstep(0.55, 0.9, noise3(v.x * 16, v.y * 16, v.z * 16)) * 0.35);
		c.lerp(tipC, warts[i++] * 0.75);
		c.lerp(endC, smoothstep(0.42, 0.56, Math.abs(v.z)) * 0.7);
	});
	return mesh(geo, mats.veg);
}

export function pearlOnion(mats, size = 0.25, seed = 1) {
	const geo = smooth(new THREE.SphereGeometry(1, 72, 54));
	eachVertex(geo, (v) => {
		const y = v.y;
		const tip = y > 0.5 ? (y - 0.5) ** 2 * 1.5 : 0;
		const base = y < -0.82 ? (y + 0.82) * 0.5 : 0;
		const lean = 0.04 * noise3(v.x * 2 + seed, v.y * 2, v.z * 2);
		v.set(v.x * size * (1 + lean), (y + tip - base) * size * 1.1, v.z * size * (1 - lean));
	});
	geo.computeVertexNormals();
	const base = C('#F6F2E4');
	const vein = C('#D6CBA6');
	const top = C('#E2DA9E');
	const root = C('#C9B48A');
	const r = rng(seed * 7 + 3);
	const veins = Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2 + (r() - 0.5) * 0.2);
	paintVertices(geo, (v, c) => {
		const th = Math.atan2(v.z, v.x);
		const y = v.y / size;
		let k = 0;
		for (const a of veins) {
			const dd = Math.abs(Math.atan2(Math.sin(th - a), Math.cos(th - a)));
			k = Math.max(k, smoothstep(0.045, 0, dd));
		}
		c.copy(base).lerp(vein, k * 0.9 * smoothstep(1.1, 0.3, Math.abs(y)));
		c.lerp(top, smoothstep(0.8, 1.25, y));
		c.lerp(root, smoothstep(-0.9, -1.02, y) * 0.85);
		c.multiplyScalar(0.97 + 0.03 * noise3(v.x * 40, v.y * 40, v.z * 40));
	});
	return mesh(geo, mats.onion);
}

/** Demi-anneau d'oignon rouge (extérieur violet, intérieur blanc rosé). */
export function redOnion(mats, arc = Math.PI * 1.15, R = 0.34, { layers = 1, seed = 3 } = {}) {
	const outer = C('#43062F');
	const ring = C('#9A2468');
	const inner = C('#F4E2EA');
	const g = new THREE.Group();
	for (let L = 0; L < layers; L++) {
		const RR = R - L * 0.075;
		const a0 = L * 0.35;
		const span = arc - L * 0.5;
		const w = 0.05;
		const hh = 0.014;
		const geo = grid(Math.round((48 * span) / Math.PI), 16, (s, t) => {
			const al = a0 + s * span;
			const ph = t * Math.PI * 2;
			const end = Math.sqrt(Math.max(0, Math.min(1, s / 0.03, (1 - s) / 0.03)));
			const cx = Math.sign(Math.cos(ph)) * Math.abs(Math.cos(ph)) ** 0.45 * w * end;
			const cz = Math.sign(Math.sin(ph)) * Math.abs(Math.sin(ph)) ** 0.45 * hh * (0.4 + 0.6 * end);
			const wob = 1 + 0.015 * noise3(Math.cos(al) * 3 + seed, Math.sin(al) * 3, L);
			const rad = RR * wob + cx;
			return [Math.cos(al) * rad, Math.sin(al) * rad, cz, s, t];
		}, (c) => {
			const al = Math.atan2(c.y, c.x);
			return new THREE.Vector3(c.x - Math.cos(al) * RR, c.y - Math.sin(al) * RR, c.z);
		});
		paintVertices(geo, (v, c) => {
			const k = (Math.hypot(v.x, v.y) - RR) / w;
			c.copy(inner).lerp(ring, smoothstep(-0.25, 0.25, k)).lerp(outer, smoothstep(0.4, 0.75, k));
		});
		g.add(mesh(geo, mats.redOnion));
	}
	return g;
}

export function olive(mats, { green = false, seed = 2 } = {}) {
	const geo = smooth(new THREE.SphereGeometry(1, 48, 32));
	const RX = 0.2;
	const RY = 0.142;
	eachVertex(geo, (v) => {
		const n = v.x;
		const crater = smoothstep(0.72, 0.98, n) * (green ? 0.1 : 0.05);
		const wrinkle = 0.006 * noise3(v.x * 5 + seed, v.y * 5, v.z * 5);
		v.set((v.x * RX - crater) * (1 + wrinkle), v.y * RY * (1 + wrinkle), v.z * RY * (1 + wrinkle));
	});
	geo.computeVertexNormals();
	const a = green ? C('#5F6E1C') : C('#151012');
	const b = green ? C('#7C8A2A') : C('#2A2024');
	const lip = green ? C('#A3A458') : C('#0D0909');
	paintVertices(geo, (v, c) => {
		c.copy(a).lerp(b, noise3(v.x * 6 + seed, v.y * 6, v.z * 6) * 0.5 + 0.5);
		c.lerp(lip, smoothstep(0.14, 0.19, v.x) * (green ? 0.6 : 0.8));
	});
	const g = new THREE.Group();
	g.add(mesh(geo, mats.glossy));
	if (green) {
		const p = smooth(new THREE.SphereGeometry(0.06, 24, 16));
		eachVertex(p, (v) => {
			v.x *= 0.7;
			v.multiplyScalar(1 + 0.15 * noise3(v.x * 60, v.y * 60, v.z * 60));
		});
		p.computeVertexNormals();
		const pim = mesh(p, mats.pimento);
		pim.position.x = RX - 0.075;
		g.add(pim);
	}
	return g;
}

/** Rondelle de chorizo, légèrement bombée : coupe marbrée des deux côtés, boyau sur la tranche. */
export function chorizoSlice(mats, r = 0.2, seed = 5) {
	const th = r * 0.24;
	const bulge = th * 0.3;
	const curl = r * 0.08;
	const Rr = (a) => r * (1 + 0.035 * noise3(Math.cos(a) * 2 + seed, Math.sin(a) * 2, seed));
	const face = (side) =>
		grid(64, 12, (s, t) => {
			const a = s * Math.PI * 2;
			const rr = t * Rr(a);
			const x = Math.cos(a) * rr;
			const z = Math.sin(a) * rr;
			const y = (side * th) / 2 + curl * t * t + (t < 1 ? side * 0.004 * noise3(x * 30, z * 30, side) : 0);
			return [x, y, z, 0.5 + (x / (2 * r)) * 0.97, 0.5 + (z / (2 * r)) * 0.97];
		}, new THREE.Vector3(0, side, 0));
	const skin = grid(64, 6, (s, t) => {
		const a = s * Math.PI * 2;
		const ph = -Math.PI / 2 + t * Math.PI;
		const rr = Rr(a) + bulge * Math.cos(ph);
		return [Math.cos(a) * rr, (Math.sin(ph) * th) / 2 + curl, Math.sin(a) * rr, s, t];
	}, (c) => new THREE.Vector3(c.x, 0, c.z));
	const geo = mergeGeometries([mergeGeometries([face(1), face(-1)]), skin], true);
	const m = new THREE.Mesh(geo, [mats.chorizoCut, mats.chorizoSkin]);
	m.castShadow = true;
	return m;
}

/** Pointe de raclette (part de meule) : pâte trouée, croûte orangée sur le bord bombé. */
export function cheeseWedge(mats, R = 0.34, seed = 1) {
	const TH = 0.5;
	const h = 0.15;
	const bulge = 0.016;
	const Rr = (a) => R * (1 + 0.012 * noise3(a * 6 + seed, seed, 0));
	const uv = (x, z) => [0.5 + (x / (2 * R)) * 0.98, 0.5 + (z / (2 * R)) * 0.98];
	const top = (side) =>
		grid(18, 10, (s, t) => {
			const a = s * TH;
			const rr = t * Rr(a);
			const x = Math.cos(a) * rr;
			const z = Math.sin(a) * rr;
			return [x, (side * h) / 2 + (side > 0 ? 0.004 * noise3(x * 20, z * 20, seed) : 0), z, ...uv(x, z)];
		}, new THREE.Vector3(0, side, 0));
	const cut = (a, out) =>
		grid(12, 6, (s, t) => {
			const rr = s * Rr(a);
			const y = (t - 0.5) * h;
			return [Math.cos(a) * rr, y, Math.sin(a) * rr, 0.5 + (rr / (2 * R)) * 0.98, 0.5 + y / (2 * R)];
		}, out);
	const rind = grid(18, 6, (s, t) => {
		const a = s * TH;
		const ph = -Math.PI / 2 + t * Math.PI;
		const rr = Rr(a) + bulge * Math.cos(ph);
		return [Math.cos(a) * rr, (Math.sin(ph) * h) / 2, Math.sin(a) * rr, s, t];
	}, (c) => new THREE.Vector3(c.x, 0, c.z));
	const pasteGeo = mergeGeometries([top(1), top(-1), cut(0, new THREE.Vector3(0, 0, -1)), cut(TH, new THREE.Vector3(-Math.sin(TH), 0, Math.cos(TH)))]);
	const geo = mergeGeometries([pasteGeo, rind], true);
	geo.translate(-Math.cos(TH / 2) * R * 0.6, 0, -Math.sin(TH / 2) * R * 0.6);
	const m = new THREE.Mesh(geo, [mats.paste, mats.pasteRind]);
	m.castShadow = true;
	return m;
}

/** Petits éléments instanciés (ciboulette, persil, oignons crispy) répartis sur une surface. */
export function scatter(geo, mat, count, place, seed = 5) {
	const im = new THREE.InstancedMesh(geo, mat, count);
	const r = rng(seed);
	const m4 = new THREE.Matrix4();
	const q = new THREE.Quaternion();
	const e = new THREE.Euler();
	for (let i = 0; i < count; i++) {
		const p = place(r);
		e.set(r() * Math.PI, r() * Math.PI * 2, r() * Math.PI);
		q.setFromEuler(e);
		const s = 0.7 + r() * 0.6;
		m4.compose(p, q, new THREE.Vector3(s, s, s));
		im.setMatrixAt(i, m4);
	}
	im.castShadow = true;
	return im;
}

export const chiveGeo = () => new THREE.CylinderGeometry(0.017, 0.017, 0.1, 8, 1);

export const parsleyGeo = (s = 1) => {
	const g = new THREE.CircleGeometry(0.03 * s, 9, 0, Math.PI * 2);
	eachVertex(g, (v) => {
		const a = Math.atan2(v.y, v.x);
		const d = Math.hypot(v.x, v.y);
		const k = 1 + 0.35 * Math.sin(a * 3 + 1) + 0.2 * noise3(Math.cos(a) * 3, Math.sin(a) * 3, 2);
		v.x = Math.cos(a) * d * k;
		v.y = Math.sin(a) * d * k * 0.8;
		v.z = 0.012 * s * noise3(v.x * 50, v.y * 50, 1) + 0.008 * s * (d / (0.03 * s)) ** 2;
	});
	g.computeVertexNormals();
	return g;
};

export const crispyGeo = () => new THREE.TorusGeometry(0.045, 0.013, 6, 14, Math.PI * 1.3);

function grid(nu, nv, fn, out) {
	const pos = [];
	const uv = [];
	for (let j = 0; j <= nv; j++) {
		for (let i = 0; i <= nu; i++) {
			const [x, y, z, u, v] = fn(i / nu, j / nv);
			pos.push(x, y, z);
			uv.push(u, v);
		}
	}
	const index = [];
	const row = nu + 1;
	for (let j = 0; j < nv; j++) {
		for (let i = 0; i < nu; i++) {
			const a = j * row + i;
			index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
		}
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
	g.setIndex(index);
	const p = g.attributes.position;
	const k = Math.floor(index.length / 6) * 3;
	const A = new THREE.Vector3().fromBufferAttribute(p, index[k]);
	const B = new THREE.Vector3().fromBufferAttribute(p, index[k + 1]);
	const Cc = new THREE.Vector3().fromBufferAttribute(p, index[k + 2]);
	const n = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(Cc, A));
	const centre = A.clone().add(B).add(Cc).divideScalar(3);
	const want = typeof out === 'function' ? out(centre) : out;
	if (n.dot(want) < 0) {
		for (let t = 0; t < index.length; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]];
		g.setIndex(index);
	}
	g.computeVertexNormals();
	return g;
}

/**
 * Demi-rondelle de citron, debout dans le plan XY (bord droit sur y = 0) :
 * deux faces de pulpe (texture détaillée), tranche droite, écorce bombée piquetée.
 */
export function lemonSlice(mats, r = 0.3) {
	const th = r * 0.19;
	const bulge = th * 0.32;
	const NA = 56;
	const NP = 8;
	const rimR = (phi) => r + bulge * Math.cos(phi);
	const face = (side) =>
		grid(NA, 18, (s, t) => {
			const a = s * Math.PI;
			const rho = t;
			const z = side * (th / 2) * (1 + 0.06 * (1 - rho * rho) + 0.04 * noise3(Math.cos(a) * rho * 6, Math.sin(a) * rho * 6, side));
			const x = Math.cos(a) * rho * r;
			const y = Math.sin(a) * rho * r;
			return [x, y, rho >= 1 ? (side * th) / 2 : z, 0.5 + (x / (2 * r)) * 0.995, 0.5 + (y / (2 * r)) * 0.995];
		}, new THREE.Vector3(0, 0, side));
	const cut = grid(40, NP, (s, t) => {
		const phi = -Math.PI / 2 + t * Math.PI;
		const x = (s * 2 - 1) * rimR(phi);
		return [x, 0, (Math.sin(phi) * th) / 2, 0.5 + (x / (2 * r)) * 0.995, 0.5 + Math.sin(phi) * 0.006];
	}, new THREE.Vector3(0, -1, 0));
	const peel = grid(NA, NP, (s, t) => {
		const a = s * Math.PI;
		const phi = -Math.PI / 2 + t * Math.PI;
		const rr = rimR(phi) * (1 + 0.006 * noise3(Math.cos(a) * 9, Math.sin(a) * 9, phi));
		return [Math.cos(a) * rr, Math.sin(a) * rr, (Math.sin(phi) * th) / 2, s, t];
	}, (c) => new THREE.Vector3(c.x, c.y, 0));
	const geo = mergeGeometries([mergeGeometries([face(1), face(-1), cut]), peel], true);
	const m = new THREE.Mesh(geo, [mats.lemonFlesh, mats.lemonRind]);
	m.castShadow = true;
	return m;
}

/* ---------------------------------------------------------------------------
   Protéines et garnitures
   ------------------------------------------------------------------------ */
export function shrimp(mats, seed = 6) {
	const pts = [];
	for (let i = 0; i <= 12; i++) {
		const a = THREE.MathUtils.degToRad(215 - i * 23);
		const rr = 0.2 - i * 0.004;
		pts.push(new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, (i / 12 - 0.5) * 0.05));
	}
	const curve = new THREE.CatmullRomCurve3(pts);
	const TS = 110;
	const RS = 22;
	const geo = new THREE.TubeGeometry(curve, TS, 1, RS, false);
	const pos = geo.attributes.position;
	const v = new THREE.Vector3();
	const c = new THREE.Vector3();
	const out = new THREE.Vector3();
	const SEG = 6.5;
	const profile = (t) => {
		let r = lerp(0.118, 0.032, t ** 1.15);
		r *= 1 + 0.07 * Math.sin(t * Math.PI * SEG * 2) ** 2;
		if (t < 0.09) r *= Math.sqrt(1 - (1 - t / 0.09) ** 2);
		if (t > 0.96) r *= Math.sqrt(Math.max(0, 1 - ((t - 0.96) / 0.04) ** 2));
		return Math.max(r, 0.0005);
	};
	for (let i = 0; i <= TS; i++) {
		const t = i / TS;
		curve.getPointAt(t, c);
		const r = profile(t);
		for (let j = 0; j <= RS; j++) {
			const k = i * (RS + 1) + j;
			v.fromBufferAttribute(pos, k).sub(c);
			v.z *= 0.82;
			v.multiplyScalar(r).add(c);
			pos.setXYZ(k, v.x, v.y, v.z);
		}
	}
	geo.computeVertexNormals();

	const belly = C('#FADCCB');
	const mid = C('#F6A27C');
	const back = C('#EC6638');
	const band = C('#C93A17');
	paintVertices(geo, (p, col, idx) => {
		const t = Math.floor(idx / (RS + 1)) / TS;
		curve.getPointAt(t, c);
		out.set(c.x, c.y, 0).normalize();
		const d = p.clone().sub(c).normalize().dot(out);
		col.copy(belly).lerp(mid, smoothstep(-0.6, 0.1, d)).lerp(back, smoothstep(0.1, 0.75, d));
		const ring = Math.abs(Math.sin(t * Math.PI * SEG));
		col.lerp(band, smoothstep(0.86, 1, 1 - ring) * smoothstep(-0.1, 0.5, d) * 0.65);
		col.lerp(C('#F8C1A6'), (1 - smoothstep(0, 0.12, t)) * 0.4);
	});
	const g = new THREE.Group();
	g.add(mesh(geo, mats.glossy));

	const end = curve.getPointAt(1);
	const tan = curve.getTangentAt(1);
	const lobe = new THREE.SphereGeometry(1, 20, 12);
	lobe.scale(0.045, 0.085, 0.014);
	lobe.translate(0, 0.07, 0);
	const tc = C('#E2532A');
	const tip = C('#F7A27F');
	paintVertices(lobe, (p, col) => col.copy(tc).lerp(tip, smoothstep(0.06, 0.15, p.y)));
	lobe.computeVertexNormals();
	const fan = new THREE.Group();
	for (const a of [-0.55, 0, 0.55]) {
		const l = mesh(lobe, mats.glossy);
		l.rotation.z = a;
		fan.add(l);
	}
	fan.position.copy(end);
	fan.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
	g.add(fan);
	return g;
}

/** Morceau mijoté (bœuf / poulet sauce brillante). */
export function stewChunk(mats, seed = 7, size = 0.13) {
	const geo = smooth(new THREE.IcosahedronGeometry(size, 4));
	eachVertex(geo, (v) => {
		const n = fbm(v.x * 8 + seed, v.y * 8, v.z * 8, 3);
		v.multiplyScalar(1 + n * 0.35);
		v.y *= 0.8;
	});
	geo.computeVertexNormals();
	const a = C('#A9441A');
	const b = C('#E1883A');
	const glaze = C('#F2A85A');
	paintVertices(geo, (v, c) => {
		c.copy(a).lerp(b, noise3(v.x * 14 + seed, v.y * 14, v.z * 14) * 0.5 + 0.5);
		c.lerp(glaze, smoothstep(0.02, 0.1, v.y) * 0.35);
	});
	return mesh(geo, mats.glossy);
}

/** Tas de thon mayonnaise (effiloché). */
export function tunaHeap(mats, seed = 8) {
	const geo = smooth(new THREE.SphereGeometry(0.62, 72, 36, 0, Math.PI * 2, 0, Math.PI / 2));
	eachVertex(geo, (v) => {
		const n = fbm(v.x * 6 + seed, v.y * 6, v.z * 6, 4);
		const lump = (noise3(v.x * 9 + seed, v.y * 9, v.z * 9) * 0.5 + 0.5) * 0.05 * smoothstep(0, 0.25, v.y);
		v.y = v.y * 0.42 + n * 0.06 * smoothstep(0, 0.2, v.y) + lump;
		v.x *= BREAD.squash * (1 + n * 0.08);
		v.z *= 1 + n * 0.08;
	});
	geo.computeVertexNormals();
	const deep = C('#8E6142');
	const a = C('#BC906A');
	const b = C('#DDBC98');
	paintVertices(geo, (v, c) => {
		c.copy(a).lerp(b, noise3(v.x * 16, v.y * 16, v.z * 16) * 0.5 + 0.5);
		c.lerp(deep, smoothstep(0.12, 0, v.y) * 0.5);
	});
	return mesh(geo, mats.matte);
}

export function tunaFlakes(mats, count, height, { rx = 0.6, rz = 0.55, seed = 12 } = {}) {
	const shapes = [0, 1, 2].map((k) => {
		const s = seed * 1.7 + k * 13.1;
		const L = [0.09, 0.075, 0.06][k];
		const Wd = [0.05, 0.055, 0.04][k];
		const Th = [0.022, 0.026, 0.02][k];
		const curl = [0.018, -0.012, 0.01][k];
		const geo = smooth(new THREE.IcosahedronGeometry(1, 3));
		const pos = geo.attributes.position;
		const uv = new Float32Array(pos.count * 2);
		const col = new Float32Array(pos.count * 3);
		const v = new THREE.Vector3();
		for (let i = 0; i < pos.count; i++) {
			v.fromBufferAttribute(pos, i);
			const a = Math.atan2(v.z, v.x);
			const torn = 1 + 0.3 * noise3(Math.cos(a) * 1.6 + s, Math.sin(a) * 1.6, s) + 0.12 * noise3(Math.cos(a) * 5 + s, Math.sin(a) * 5, s + 3);
			const top = v.y > 0;
			const slab = Math.sign(v.y) * Math.abs(v.y) ** 0.55;
			const x = v.x * L * torn;
			const z = v.z * Wd * torn;
			let y = slab * Th * (0.8 + 0.2 * noise3(x * 25, s, z * 25));
			if (top) {
				y += noise3(x * 14 + s, 0, z * 14) > 0.2 ? 0.007 : 0;
				y += 0.003 * noise3(x * 6, s, z * 95);
			}
			y += (x / L) ** 2 * curl;
			pos.setXYZ(i, x, y, z);
			uv[i * 2] = x / (2 * L) + 0.5;
			uv[i * 2 + 1] = z / (2 * Wd) + 0.5;
			const shade = (0.74 + 0.26 * smoothstep(-Th, Th, y)) * (1 + 0.07 * noise3(x * 5, s, z * 70));
			col[i * 3] = shade;
			col[i * 3 + 1] = shade * 0.985;
			col[i * 3 + 2] = shade * 0.97;
		}
		geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
		geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
		geo.computeVertexNormals();
		return geo;
	});
	const pal = ['#D8B48E', '#CFA37D', '#C49473', '#E3C4A2', '#B9845F', '#DDB79E', '#A97650', '#E8CFB2'].map(C);
	const per = Math.ceil(count / shapes.length);
	const ims = shapes.map((g) => new THREE.InstancedMesh(g, mats.flake, per));
	const r = rng(seed);
	const m4 = new THREE.Matrix4();
	const q = new THREE.Quaternion();
	const qy = new THREE.Quaternion();
	const qt = new THREE.Quaternion();
	const n = new THREE.Vector3();
	const up = new THREE.Vector3(0, 1, 0);
	const sc = new THREE.Vector3();
	const p = new THREE.Vector3();
	const e = 0.02;
	for (let i = 0; i < per * shapes.length; i++) {
		const a = r() * Math.PI * 2;
		const hy = 0.02 + r() * 0.98;
		const d = Math.min(0.995, Math.sqrt(1 - hy * hy));
		const x = Math.cos(a) * d * rx;
		const z = Math.sin(a) * d * rz;
		const y = height(x, z);
		n.set(-(height(x + e, z) - height(x - e, z)) / (2 * e), 1, -(height(x, z + e) - height(x, z - e)) / (2 * e)).normalize();
		q.setFromUnitVectors(up, n);
		qy.setFromAxisAngle(up, r() * Math.PI * 2);
		qt.setFromEuler(new THREE.Euler((r() - 0.5) * 0.8, 0, (r() - 0.5) * 0.8));
		q.multiply(qy).multiply(qt);
		const s = 0.75 + r() * 0.6;
		sc.set(s * (0.85 + r() * 0.3), s * (0.8 + r() * 0.4), s);
		p.set(x, y - 0.012 + r() * r() * 0.05, z);
		m4.compose(p, q, sc);
		const im = ims[i % shapes.length];
		const k = Math.floor(i / shapes.length);
		im.setMatrixAt(k, m4);
		im.setColorAt(k, pal[Math.floor(r() * pal.length)]);
	}
	const g = new THREE.Group();
	ims.forEach((im) => {
		im.castShadow = true;
		g.add(im);
	});
	return g;
}

/** Petits éclats posés sur une surface (paprika, oignon rouge haché…). */
export function sprinkle(geo, mat, count, height, { rx = 0.55, rz = 0.5, seed = 13, colors = null, lift = 0.01 } = {}) {
	const im = new THREE.InstancedMesh(geo, mat, count);
	const r = rng(seed);
	const m4 = new THREE.Matrix4();
	const q = new THREE.Quaternion();
	const e = new THREE.Euler();
	for (let i = 0; i < count; i++) {
		const a = r() * Math.PI * 2;
		const d = Math.sqrt(r());
		const x = Math.cos(a) * d * rx;
		const z = Math.sin(a) * d * rz;
		e.set(r() * Math.PI, r() * Math.PI, r() * Math.PI);
		q.setFromEuler(e);
		const s = 0.6 + r() * 0.8;
		m4.compose(new THREE.Vector3(x, height(x, z) + lift, z), q, new THREE.Vector3(s, s, s));
		im.setMatrixAt(i, m4);
		if (colors) im.setColorAt(i, colors[Math.floor(r() * colors.length)]);
	}
	return im;
}

export const dustGeo = () => new THREE.IcosahedronGeometry(0.011, 0);
export const diceGeo = () => new RoundedBoxGeometry(0.06, 0.035, 0.05, 1, 0.01);

/** Cube de pomme de terre rôtie ou de chorizo. */
export function cube(mats, kind = 'potato', seed = 9) {
	const potato = kind === 'potato';
	const rr = rng(seed * 3 + 1);
	const s = (potato ? [0.34, 0.27, 0.3] : [0.22, 0.2, 0.22]).map((v) => (potato ? v * (0.82 + rr() * 0.36) : v));
	const geo = potato ? smooth(new THREE.IcosahedronGeometry(1, 4)) : new RoundedBoxGeometry(s[0], s[1], s[2], 3, 0.05);
	if (potato) {
		const se = (x) => Math.sign(x) * Math.abs(x) ** 0.4;
		eachVertex(geo, (v) => v.set((se(v.x) * s[0]) / 2, (se(v.y) * s[1]) / 2, (se(v.z) * s[2]) / 2));
	}
	eachVertex(geo, (v) => {
		const n = noise3(v.x * 9 + seed, v.y * 9, v.z * 9);
		const low = potato ? noise3(v.x * 3 + seed, v.y * 3, v.z * 3 + 7) * 0.26 + noise3(v.x * 6 + 4, v.y * 6 + seed, v.z * 6) * 0.08 : 0;
		const grain = potato ? noise3(v.x * 70, v.y * 70, v.z * 70) * 0.012 : 0;
		v.multiplyScalar(1 + n * 0.06 + low + grain);
	});
	const cols = potato ? ['#F1D68E', '#F8E6B4', '#A8692A'] : ['#B9351A', '#E1612E', '#F3C6A4'];
	const [a, b, d] = cols.map(C);
	const crisp = C('#D89A40');
	const skin = C('#8E6331');
	const axis = Math.floor(rr() * 3);
	const sign = rr() < 0.5 ? -1 : 1;
	paintVertices(geo, (v, c) => {
		const n = noise3(v.x * 7 + seed, v.y * 7, v.z * 7) * 0.5 + 0.5;
		c.copy(a).lerp(b, n * 0.7);
		if (potato) {
			const e = Math.abs(v.x) / (s[0] / 2) + Math.abs(v.y) / (s[1] / 2) + Math.abs(v.z) / (s[2] / 2);
			c.lerp(crisp, smoothstep(1.5, 2.3, e) * 0.8);
			const f = (sign * [v.x, v.y, v.z][axis]) / (s[axis] / 2);
			c.lerp(skin, smoothstep(0.62, 0.85, f) * (0.7 + 0.3 * noise3(v.x * 40, v.y * 40, v.z * 40)));
			c.lerp(d, smoothstep(0.55, 0.8, noise3(v.x * 34 + seed, v.y * 34, v.z * 34)) * 0.7);
			c.lerp(crisp, smoothstep(0.5, 0.75, noise3(v.x * 22, v.y * 22 + seed, v.z * 22)) * 0.5);
		}
		const spot = smoothstep(0.55, 0.8, noise3(v.x * 13 + 3, v.y * 13, v.z * 13 + seed));
		c.lerp(d, spot * 0.6);
	});
	geo.computeVertexNormals();
	return mesh(geo, potato ? mats.potato : mats.glossy);
}

/** Filet de sauce qui serpente sur une surface. height(x, z) donne l'altitude. */
export function drizzle(mats, mat, { width = 1.2, depth = 0.7, turns = 5, height = () => 0.4, radius = 0.024, seed = 10 } = {}) {
	const r = rng(seed);
	const pts = [];
	const n = turns * 2 + 1;
	for (let i = 0; i < n; i++) {
		const x = (i / (n - 1) - 0.5) * width + (r() - 0.5) * 0.06;
		const z = (i % 2 ? 0.5 : -0.5) * depth * (0.75 + r() * 0.25);
		pts.push(new THREE.Vector3(x, height(x, z) + radius * 0.6, z));
		if (i < n - 1) {
			const xm = x + width / (n - 1) / 2;
			pts.push(new THREE.Vector3(xm, height(xm, 0) + radius * 0.8, (r() - 0.5) * depth * 0.2));
		}
	}
	const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
	const SEG = 260;
	const RAD = 10;
	const geo = new THREE.TubeGeometry(curve, SEG, radius, RAD, false);
	const p = geo.attributes.position;
	const c = new THREE.Vector3();
	const o = new THREE.Vector3();
	for (let i = 0; i <= SEG; i++) {
		const t = i / SEG;
		curve.getPointAt(t, c);
		const k = (0.7 + 0.45 * (noise3(t * 14, seed, 0.5) * 0.5 + 0.5)) * smoothstep(0, 0.04, t) * smoothstep(1, 0.96, t);
		for (let j = 0; j <= RAD; j++) {
			const idx = i * (RAD + 1) + j;
			o.fromBufferAttribute(p, idx).sub(c);
			o.x *= k * 1.15;
			o.z *= k * 1.15;
			o.y = o.y * k * 0.6 - radius * 0.2;
			p.setXYZ(idx, c.x + o.x, c.y + o.y, c.z + o.z);
		}
	}
	geo.computeVertexNormals();
	const m = mesh(geo, mat);
	m.userData.indexCount = geo.index.count;
	return m;
}

/* ---------------------------------------------------------------------------
   Pics, drapeau, vaisselle
   ------------------------------------------------------------------------ */
export function knotPick(mats, length = 2.1) {
	const g = new THREE.Group();
	const shaft = new THREE.CylinderGeometry(0.02, 0.013, length, 10);
	shaft.translate(0, length / 2 + 0.08, 0);
	const tip = new THREE.ConeGeometry(0.013, 0.08, 10);
	tip.rotateX(Math.PI);
	tip.translate(0, 0.04, 0);
	const pts = [
		[0, 0, 0], [0.04, 0.1, 0.01], [0.15, 0.22, 0.02], [0.13, 0.36, 0], [0.02, 0.4, -0.02],
		[-0.09, 0.32, -0.01], [-0.07, 0.18, 0.01], [0.03, 0.08, 0.02], [0.16, 0.04, 0.02], [0.24, 0.07, 0.01],
	].map(([x, y, z]) => new THREE.Vector3(x, y + length + 0.06, z));
	const knot = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 0.022, 8, false);
	g.add(mesh(mergeGeometries([shaft, tip]), mats.bamboo));
	g.add(mesh(knot, mats.bamboo));
	return g;
}

/** Pic droit avec drapeau qui flotte et réagit à la vitesse du plat. */
export function flagPick(mats, length = 2.5) {
	const g = new THREE.Group();
	const shaft = new THREE.CylinderGeometry(0.022, 0.014, length, 12);
	shaft.translate(0, length / 2 + 0.08, 0);
	const tip = new THREE.ConeGeometry(0.014, 0.08, 12);
	tip.rotateX(Math.PI);
	tip.translate(0, 0.04, 0);
	const ball = new THREE.SphereGeometry(0.04, 16, 12);
	ball.translate(0, length + 0.1, 0);
	g.add(mesh(mergeGeometries([shaft, tip, ball]), mats.bamboo));

	const W = 0.92;
	const H = 0.57;
	const fg = new THREE.PlaneGeometry(W, H, 28, 14);
	fg.translate(W / 2, 0, 0);
	const base = fg.attributes.position.array.slice();
	const flag = mesh(fg, mats.flag);
	flag.position.set(0.02, length - H / 2 + 0.02, 0);
	const back = mesh(fg, mats.flagBack);
	flag.add(back);
	g.add(flag);
	const wave = (t, amp = 1, windX = 0) => {
		const a = Math.min(2.1, Math.max(0.25, amp));
		const lag = Math.max(-0.22, Math.min(0.22, -windX * 0.045));
		const p = fg.attributes.position;
		for (let i = 0; i < p.count; i++) {
			const x = base[i * 3];
			const y = base[i * 3 + 1];
			const k = x / W;
			const z =
				(Math.sin(x * 6.5 - t * 4.2) * 0.07 +
					Math.sin(x * 3 + y * 4 - t * 2.3) * 0.025 +
					Math.sin(x * 11 - t * 7.5) * 0.012 * Math.max(0, a - 1)) *
					k *
					a +
				lag * k * k;
			p.setXYZ(
				i,
				x - k * k * 0.028 * a,
				y - k * 0.028 * Math.sin(t * 2) - Math.abs(lag) * 0.08 * k * k,
				z
			);
		}
		p.needsUpdate = true;
		fg.computeVertexNormals();
	};
	wave(0);
	return { group: g, flag, wave };
}

/** Planche d'ardoise aux bords irréguliers. */
export function slateBoard(mats, w = 4.6, d = 1.5) {
	const geo = new RoundedBoxGeometry(w, 0.09, d, 3, 0.02);
	eachVertex(geo, (v) => {
		const ex = smoothstep(w / 2 - 0.12, w / 2, Math.abs(v.x));
		const ez = smoothstep(d / 2 - 0.1, d / 2, Math.abs(v.z));
		const e = Math.max(ex, ez);
		const n = noise3(v.x * 3, v.y * 3, v.z * 3);
		v.x -= Math.sign(v.x) * ex * Math.abs(n) * 0.06;
		v.z -= Math.sign(v.z) * ez * Math.abs(n) * 0.05;
		if (v.y > 0) v.y += e * n * 0.01 + 0.004 * noise3(v.x * 2, 0, v.z * 6);
	});
	geo.computeVertexNormals();
	const m = mesh(geo, mats.slate);
	m.receiveShadow = true;
	return m;
}

export function crumbs(mats, count = 30, { rx = 1.25, rx2 = 2.1, rz = 0.72, seed = 15 } = {}) {
	const geo = smooth(new THREE.IcosahedronGeometry(0.024, 1));
	eachVertex(geo, (v) => {
		v.multiplyScalar(1 + noise3(v.x * 60, v.y * 60, v.z * 60) * 0.35);
		v.y *= 0.6;
	});
	geo.computeVertexNormals();
	const im = new THREE.InstancedMesh(geo, mats.bits, count);
	const pal = ['#EBD7AC', '#E2C893', '#B97B3B', '#8E4B1E', '#2A211B'].map(C);
	const r = rng(seed);
	const m4 = new THREE.Matrix4();
	const q = new THREE.Quaternion();
	const e = new THREE.Euler();
	for (let i = 0; i < count; i++) {
		const a = r() * Math.PI * 2;
		const d = 1 + r() * r() * (rx2 / rx - 1);
		const x = Math.cos(a) * d * rx;
		const z = Math.max(-rz, Math.min(rz, Math.sin(a) * d * 0.95));
		e.set(r() * 0.6, r() * Math.PI * 2, r() * 0.6);
		q.setFromEuler(e);
		const s = 0.45 + r() * r() * 1.4;
		m4.compose(new THREE.Vector3(x, 0.008 * s, z), q, new THREE.Vector3(s, s, s));
		im.setMatrixAt(i, m4);
		im.setColorAt(i, pal[Math.floor(r() * pal.length)]);
	}
	return im;
}

export function cazuelaPot(mats) {
	const prof = [
		[0, 0.1], [0.82, 0.1], [0.98, 0.16], [1.06, 0.4], [1.09, 0.56], [1.12, 0.6], [1.17, 0.6],
		[1.2, 0.56], [1.17, 0.38], [1.1, 0.12], [1.0, 0.02], [0.9, 0], [0, 0],
	].map(([r, y]) => new THREE.Vector2(r, y));
	const body = smooth(new THREE.LatheGeometry(prof, 112));
	body.computeVertexNormals();
	const g = new THREE.Group();
	g.add(mesh(body, mats.pot));
	const ear = new THREE.TorusGeometry(0.2, 0.06, 14, 28, Math.PI);
	ear.scale(1, 1, 0.55);
	ear.rotateZ(-Math.PI / 2);
	ear.rotateX(Math.PI / 2);
	for (const s of [-1, 1]) {
		const e = mesh(ear, mats.pot);
		e.position.set(s * 1.1, 0.5, 0);
		if (s < 0) e.rotation.y = Math.PI;
		g.add(e);
	}
	return g;
}

export function woodFork(mats) {
	const sh = new THREE.Shape();
	const tine = (x0, x1) => {
		sh.lineTo(x0, 0.03);
		sh.quadraticCurveTo((x0 + x1) / 2, -0.012, x1, 0.03);
	};
	sh.moveTo(-0.072, 0.24);
	tine(-0.072, -0.04);
	sh.lineTo(-0.04, 0.2);
	sh.lineTo(-0.016, 0.2);
	tine(-0.016, 0.016);
	sh.lineTo(0.016, 0.2);
	sh.lineTo(0.04, 0.2);
	tine(0.04, 0.072);
	sh.lineTo(0.072, 0.24);
	sh.quadraticCurveTo(0.07, 0.36, 0.032, 0.44);
	sh.lineTo(0.026, 1.18);
	sh.quadraticCurveTo(0, 1.25, -0.026, 1.18);
	sh.lineTo(-0.032, 0.44);
	sh.quadraticCurveTo(-0.07, 0.36, -0.072, 0.24);
	const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 8 });
	geo.translate(0, -0.625, -0.008);
	geo.rotateX(Math.PI / 2);
	geo.computeVertexNormals();
	return mesh(geo, mats.bamboo);
}

export function meltBlanket(mats, height, { R = 1.0, flatR = 0.78, flatY = 1.0, seed = 3 } = {}) {
	const melt = [];
	const geo = grid(112, 30, (s, t) => {
		const a = s * Math.PI * 2;
		const sq = 1 + 0.06 * Math.cos(a * 4);
		const xf = Math.cos(a) * t * flatR * sq;
		const zf = Math.sin(a) * t * flatR * sq;
		const x = Math.cos(a) * t * R;
		const z = Math.sin(a) * t * R;
		melt.push(x, height(x, z) + 0.004 * noise3(x * 20, z * 20, seed), z);
		return [xf, flatY + 0.012 * noise3(xf * 3, zf * 3, seed) - 0.03 * t * t, zf, 0.5 + x / 2.8, 0.5 + z / 2.8];
	}, new THREE.Vector3(0, 1, 0));
	const tmp = new THREE.BufferGeometry();
	tmp.setIndex(geo.index);
	tmp.setAttribute('position', new THREE.Float32BufferAttribute(melt, 3));
	tmp.computeVertexNormals();
	geo.morphAttributes.position = [tmp.attributes.position.clone()];
	geo.morphAttributes.normal = [tmp.attributes.normal.clone()];
	tmp.dispose();
	const m = new THREE.Mesh(geo, mats.cheeseBlanket);
	m.morphTargetInfluences = [1];
	m.castShadow = true;
	return m;
}

/* ---------------------------------------------------------------------------
   Boissons
   ------------------------------------------------------------------------ */
export function beerMug(mats) {
	const g = new THREE.Group();
	const outer = [
		[0, 0], [0.5, 0], [0.57, 0.03], [0.59, 0.14], [0.6, 1.55], [0.62, 1.6], [0.59, 1.63], [0.56, 1.6],
		[0.545, 0.24], [0.5, 0.2], [0, 0.19],
	].map(([r, y]) => new THREE.Vector2(r, y));
	const glass = mesh(new THREE.LatheGeometry(outer, 72), mats.glass, false);
	glass.renderOrder = 3;

	const beer = new THREE.LatheGeometry([[0, 0.205], [0.5, 0.215], [0.535, 0.26], [0.538, 1.28], [0, 1.28]].map(([r, y]) => new THREE.Vector2(r, y)), 72);
	const liquid = mesh(beer, mats.beer, false);
	liquid.renderOrder = 1;

	const foamGeo = new THREE.LatheGeometry([[0, 1.25], [0.54, 1.25], [0.575, 1.42], [0.6, 1.6], [0.56, 1.73], [0.36, 1.82], [0.12, 1.86], [0, 1.865]].map(([r, y]) => new THREE.Vector2(r, y)), 96, 0, Math.PI * 2);
	eachVertex(foamGeo, (v) => {
		if (v.y > 1.4) {
			const n = fbm(v.x * 5, v.y * 5, v.z * 5, 3);
			const k = 1 + n * 0.08;
			v.x *= k;
			v.z *= k;
			v.y += n * 0.05;
		}
	});
	foamGeo.computeVertexNormals();
	const foam = mesh(foamGeo, mats.foam, false);
	foam.renderOrder = 2;

	const handleGeo = new THREE.TorusGeometry(0.36, 0.075, 16, 44, Math.PI);
	handleGeo.rotateZ(-Math.PI / 2);
	const handle = mesh(handleGeo, mats.glass, false);
	handle.position.set(0.58, 0.88, 0);
	handle.renderOrder = 3;

	const N = 70;
	const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.012, 6, 4), mats.bubble, N);
	const r = rng(11);
	const seeds = Array.from({ length: N }, () => [r() * Math.PI * 2, Math.sqrt(r()) * 0.46, r(), 0.15 + r() * 0.35]);
	const m4 = new THREE.Matrix4();
	const update = (t, excite = 0) => {
		const boost = 1 + Math.min(2, Math.max(0, excite)) * 0.85;
		const wobbleAmp = 0.008 + Math.min(1.5, Math.max(0, excite)) * 0.018;
		for (let i = 0; i < N; i++) {
			const [a, d, o, sp] = seeds[i];
			const y = 0.25 + ((o + t * sp * boost) % 1) * 1.0;
			const swirl = Math.sin(t * 5 + o * 18) * wobbleAmp;
			m4.makeTranslation(Math.cos(a) * d + swirl, y, Math.sin(a) * d + swirl * 0.6);
			bubbles.setMatrixAt(i, m4);
		}
		bubbles.instanceMatrix.needsUpdate = true;
	};
	update(0);
	g.add(liquid, foam, bubbles, glass, handle);
	return { group: g, update };
}

export function wineGlass(mats) {
	const g = new THREE.Group();
	const B0 = 0.9;
	const B1 = 1.96;
	const RMAX = 0.475;
	const RRIM = 0.405;
	const TM = 0.42;
	const bowlR = (t) => (t < TM ? RMAX * Math.sqrt(Math.max(0, 1 - (1 - t / TM) ** 2)) : RMAX - (RMAX - RRIM) * ((t - TM) / (1 - TM)) ** 1.6);
	const N = 44;
	const outer = [];
	const inner = [];
	for (let i = 0; i <= N; i++) {
		const t = i / N;
		const y = B0 + t * (B1 - B0);
		outer.push([Math.max(0.035 * (1 - t) ** 4, bowlR(t)), y]);
		const ti = Math.min(1, (y - (B0 + 0.04)) / (B1 - B0 - 0.04));
		if (ti >= 0) inner.push([Math.max(0, bowlR(t) - 0.016), y + 0.04 * (1 - t) ** 3]);
	}
	const prof = [
		[0, 0], [0.42, 0], [0.44, 0.02], [0.41, 0.045], [0.07, 0.075], [0.035, 0.16], [0.035, 0.82], [0.05, 0.87],
		...outer.slice(1),
		[RRIM - 0.008, B1 + 0.006],
		...inner.slice(1).reverse(),
		[0, B0 + 0.045],
	].map(([r, y]) => new THREE.Vector2(r, y));
	const glass = mesh(new THREE.LatheGeometry(prof, 96), mats.glass, false);
	glass.renderOrder = 3;

	const wp = [[0, B0 + 0.05]];
	for (let i = 1; i <= N; i++) {
		const t = i / N;
		const y = B0 + t * (B1 - B0);
		if (y > 1.66) break;
		wp.push([Math.max(0, bowlR(t) - 0.022), Math.max(B0 + 0.05, y + 0.04 * (1 - t) ** 3)]);
	}
	wp.push([0, wp[wp.length - 1][1]]);
	const wineGeo = new THREE.LatheGeometry(wp.map(([r, y]) => new THREE.Vector2(r, y)), 96);
	const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
	const body = mats.wine.clone();
	body.clippingPlanes = [plane];
	const surface = new THREE.MeshBasicMaterial({ color: C('#8E1630'), side: THREE.BackSide, clippingPlanes: [plane] });
	const wine = mesh(wineGeo, body, false);
	const cap = mesh(wineGeo, surface, false);
	wine.renderOrder = 1;
	cap.renderOrder = 1;
	g.add(cap, wine, glass);

	const LEVEL = 1.33;
	const p = new THREE.Vector3();
	const settle = (sloshX = 0, sloshZ = 0) => {
		g.updateWorldMatrix(true, false);
		p.set(0, LEVEL, 0).applyMatrix4(g.matrixWorld);
		plane.normal.set(
			Math.max(-0.42, Math.min(0.42, sloshX)),
			-1,
			Math.max(-0.42, Math.min(0.42, sloshZ))
		).normalize();
		plane.constant = -plane.normal.dot(p);
	};
	return { group: g, settle };
}

/**
 * Cold-Pressed Fresh Mango-Passion Juice Bottle (100% Halal):
 * Clear glass apothecary bottle, sloshing pressed tropical juice via clipping plane,
 * swirling citrus-pulp motes, chilled condensation beads, espresso-gold cap & Ayesha label.
 */
export function juiceBottle(mats) {
	const g = new THREE.Group();

	// Clear glass bottle silhouette (resting base y = 0, neck top y = 1.72)
	const outerProf = [
		[0, 0], [0.38, 0], [0.44, 0.03], [0.46, 0.12], [0.46, 1.04],
		[0.44, 1.18], [0.35, 1.34], [0.23, 1.48], [0.20, 1.56],
		[0.20, 1.70], [0.215, 1.72], [0.185, 1.72], [0.175, 1.56],
		[0.21, 1.46], [0.33, 1.31], [0.415, 1.15], [0.425, 1.02],
		[0.425, 0.16], [0.36, 0.12], [0, 0.115],
	].map(([r, y]) => new THREE.Vector2(r, y));
	const glass = mesh(new THREE.LatheGeometry(outerProf, 72), mats.glass, false);
	glass.renderOrder = 4;

	// Live sloshing pressed mango-passion juice inside the bottle
	const liquidProf = [
		[0, 0.125], [0.36, 0.135], [0.415, 0.17], [0.418, 1.04],
		[0.398, 1.17], [0.315, 1.32], [0.21, 1.45], [0, 1.45],
	].map(([r, y]) => new THREE.Vector2(r, y));
	const liquidGeo = new THREE.LatheGeometry(liquidProf, 72);
	const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
	const bodyMat = mats.juice.clone();
	bodyMat.clippingPlanes = [plane];
	const capSurfaceMat = new THREE.MeshBasicMaterial({
		color: C('#FFB62E'),
		side: THREE.BackSide,
		clippingPlanes: [plane],
	});
	const liquid = mesh(liquidGeo, bodyMat, false);
	const surfaceCap = mesh(liquidGeo, capSurfaceMat, false);
	liquid.renderOrder = 1;
	surfaceCap.renderOrder = 1;

	// Wraparound Warm Cream "AYESHA · FRESH PRESSED" label (front facing +Z)
	const labelGeo = new THREE.CylinderGeometry(0.464, 0.464, 0.56, 64, 1, true);
	labelGeo.translate(0, 0.62, 0);
	labelGeo.rotateY(Math.PI); // aligns u = 0.5 directly toward camera (+Z)
	const label = mesh(labelGeo, mats.juiceLabel, false);
	label.renderOrder = 3;

	// Matte Espresso screw cap with subtle gold collar ring
	const capGeo = new THREE.CylinderGeometry(0.225, 0.228, 0.19, 48);
	capGeo.translate(0, 1.78, 0);
	const cap = mesh(capGeo, mats.juiceCap, false);
	const goldBandGeo = new THREE.CylinderGeometry(0.232, 0.232, 0.032, 48);
	goldBandGeo.translate(0, 1.69, 0);
	const goldBand = mesh(goldBandGeo, mats.amberSauce, false);

	// Suspended natural fruit-pulp & golden sparkle motes swirling inside the juice
	const N = 46;
	const pulp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 6, 4), mats.juicePulp, N);
	pulp.renderOrder = 2;
	const r = rng(29);
	const seeds = Array.from({ length: N }, () => [
		r() * Math.PI * 2,
		Math.sqrt(r()) * 0.34,
		r(),
		0.12 + r() * 0.26,
	]);

	// Subtle chilled condensation droplets on the upper glass shoulder
	const dropCount = 26;
	const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.013, 8, 6), mats.condensation, dropCount);
	drops.renderOrder = 5;
	const m4 = new THREE.Matrix4();
	const q = new THREE.Quaternion();
	const sc = new THREE.Vector3();
	for (let i = 0; i < dropCount; i++) {
		const a = r() * Math.PI * 2;
		const y = 0.96 + r() * 0.42;
		const rad = y < 1.06 ? 0.465 : lerp(0.465, 0.28, (y - 1.06) / 0.36);
		const s = 0.65 + r() * 0.85;
		sc.set(s, s * 1.25, s);
		m4.compose(new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad), q, sc);
		drops.setMatrixAt(i, m4);
	}
	drops.instanceMatrix.needsUpdate = true;

	const LEVEL = 1.24;
	const p = new THREE.Vector3();
	const settle = (sloshX = 0, sloshZ = 0) => {
		g.updateWorldMatrix(true, false);
		p.set(0, LEVEL, 0).applyMatrix4(g.matrixWorld);
		plane.normal
			.set(
				Math.max(-0.38, Math.min(0.38, sloshX)),
				-1,
				Math.max(-0.38, Math.min(0.38, sloshZ))
			)
			.normalize();
		plane.constant = -plane.normal.dot(p);
	};

	const update = (t, excite = 0) => {
		const boost = 1 + Math.min(2, Math.max(0, excite)) * 0.9;
		const swirlAmp = 0.01 + Math.min(1.5, Math.max(0, excite)) * 0.02;
		for (let i = 0; i < N; i++) {
			const [a, d, o, sp] = seeds[i];
			const y = 0.18 + ((o + t * sp * boost * 0.55) % 1) * 0.96;
			const ang = a + t * (0.25 + excite * 0.6);
			m4.makeTranslation(
				Math.cos(ang) * d + Math.sin(t * 4 + o * 14) * swirlAmp,
				y,
				Math.sin(ang) * d + Math.cos(t * 3.5 + o * 14) * swirlAmp
			);
			pulp.setMatrixAt(i, m4);
		}
		pulp.instanceMatrix.needsUpdate = true;
	};

	update(0);
	g.add(surfaceCap, liquid, pulp, label, glass, drops, cap, goldBand);
	return { group: g, update, settle };
}

/**
 * Artisanal Hot Coffee / Spiced Chai Café Tumbler (100% Halal):
 * Tapered Warm Cream cup, ribbed kraft Ayesha heat-sleeve, matte Espresso dome sip-lid,
 * and reactive rising steam wisps that swirl faster on clink.
 */
export function coffeeTumbler(mats) {
	const g = new THREE.Group();

	// Tapered café tumbler body (base y = 0, rim y = 1.52)
	const cupProf = [
		[0, 0], [0.31, 0], [0.33, 0.02], [0.48, 1.48], [0.505, 1.51],
		[0.49, 1.535], [0.46, 1.51], [0.31, 0.06], [0, 0.06],
	].map(([r, y]) => new THREE.Vector2(r, y));
	const cup = mesh(new THREE.LatheGeometry(cupProf, 72), mats.tumblerCup, false);

	// Corrugated kraft heat-sleeve centered on mid-body (front medallion facing +Z)
	const sleeveGeo = new THREE.CylinderGeometry(0.452, 0.394, 0.58, 64, 1, true);
	sleeveGeo.translate(0, 0.82, 0);
	sleeveGeo.rotateY(Math.PI);
	const sleeve = mesh(sleeveGeo, mats.tumblerSleeve, false);

	// Matte Espresso snap-on dome sip-lid with raised drinking collar
	const lidProf = [
		[0.495, 1.48], [0.538, 1.485], [0.542, 1.565], [0.515, 1.585],
		[0.485, 1.60], [0.47, 1.715], [0.435, 1.745], [0.38, 1.745],
		[0.365, 1.70], [0, 1.70],
	].map(([r, y]) => new THREE.Vector2(r, y));
	const lid = mesh(new THREE.LatheGeometry(lidProf, 72), mats.tumblerLid, false);

	// Raised drinking sip-spout & tiny air-vent dot on the lid rim
	const spoutGeo = new RoundedBoxGeometry(0.16, 0.055, 0.085, 2, 0.018);
	const spout = mesh(spoutGeo, mats.tumblerLid, false);
	spout.position.set(0, 1.748, 0.39);
	const sipSlot = mesh(
		new THREE.BoxGeometry(0.08, 0.015, 0.024),
		mats.pepper,
		false
	);
	sipSlot.position.set(0, 1.775, 0.395);

	// Rising hot chai/coffee steam wisps emerging from the sip spout
	const steamGroup = new THREE.Group();
	steamGroup.position.set(0, 1.78, 0.24);
	const wisps = [];
	for (let i = 0; i < 3; i++) {
		const geo = new THREE.PlaneGeometry(0.14, 0.68, 3, 12);
		geo.translate(0, 0.34, 0);
		const basePos = geo.attributes.position.array.slice();
		const mat = new THREE.MeshBasicMaterial({
			color: 0xfaf6e8,
			transparent: true,
			opacity: 0,
			depthWrite: false,
			side: THREE.DoubleSide,
		});
		const wMesh = new THREE.Mesh(geo, mat);
		const a = (i / 3) * Math.PI * 2 + 0.4;
		wMesh.position.set(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08);
		wMesh.rotation.y = a;
		wMesh.renderOrder = 5;
		steamGroup.add(wMesh);
		wisps.push({ mesh: wMesh, geo, basePos, phase: i * 2.09, speed: 0.78 + i * 0.14 });
	}

	const update = (t, excite = 0) => {
		const boost = 1 + Math.min(1.6, Math.max(0, excite)) * 0.65;
		for (const w of wisps) {
			const cycle = (t * 0.32 * w.speed * boost + w.phase / (Math.PI * 2)) % 1;
			const fade = Math.sin(cycle * Math.PI);
			w.mesh.material.opacity = (0.14 + excite * 0.06) * fade;
			w.mesh.position.y = cycle * 0.38;

			const pos = w.geo.attributes.position;
			for (let k = 0; k < pos.count; k++) {
				const bx = w.basePos[k * 3];
				const by = w.basePos[k * 3 + 1];
				const hNorm = by / 0.68;
				const swayX = Math.sin(by * 6.0 - t * 2.6 * w.speed + w.phase) * 0.095 * hNorm * boost;
				const swayZ = Math.cos(by * 5.0 - t * 2.1 * w.speed + w.phase) * 0.065 * hNorm * boost;
				const taper = 1.0 - Math.abs(hNorm - 0.42) * 0.85;
				pos.setXYZ(k, bx * Math.max(0.25, taper) + swayX, by, swayZ);
			}
			pos.needsUpdate = true;
		}
	};

	update(0);
	g.add(cup, sleeve, lid, spout, sipSlot, steamGroup);
	return { group: g, update };
}

export function sparks(mats, count = 9) {
	const g = new THREE.Group();
	const geo = new THREE.CapsuleGeometry(0.018, 0.22, 4, 8);
	for (let i = 0; i < count; i++) {
		const m = new THREE.Mesh(geo, mats.spark);
		const a = (i / count) * Math.PI * 2;
		m.userData.dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
		m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), m.userData.dir);
		m.visible = false;
		g.add(m);
	}
	g.userData.play = (k, radius = 0.8) => {
		g.children.forEach((m) => {
			m.visible = k > 0 && k < 1;
			const e = 1 - (1 - k) ** 3;
			m.position.copy(m.userData.dir).multiplyScalar(radius * (0.45 + e * 0.6));
			const s = Math.sin(Math.min(1, k) * Math.PI);
			m.scale.set(1, Math.max(0.001, s), 1);
		});
	};
	return g;
}

export function contactShadow(mats, w = 2.6, d = 2) {
	const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mats.shadow);
	m.rotation.x = -Math.PI / 2;
	m.renderOrder = -1;
	return m;
}

/* ---------------------------------------------------------------------------
   Gourmet Burger & Loaded Fries Build Primitives (Ayesha Warm Amber Edition)
   ------------------------------------------------------------------------ */

/** Toasted brioche bottom bun (origin at bottom center y = 0, height ~0.26). */
export function burgerBunBottom(mats, { radius = 0.96, height = 0.26, seed = 1 } = {}) {
	const g = new THREE.Group();
	const geo = smooth(new THREE.CylinderGeometry(radius, radius * 0.92, height, 64, 12));
	eachVertex(geo, (v) => {
		const ny = (v.y + height * 0.5) / height; // 0 = base, 1 = cut top
		const bulge = Math.sin(ny * Math.PI) * 0.06;
		const roundBottom = smoothstep(0.24, 0, ny) * 0.09;
		const organic = 1 + bulge - roundBottom + 0.015 * noise3(v.x * 2.4 + seed, v.y * 4, v.z * 2.4);
		v.x *= organic;
		v.z *= organic;
		v.y += height * 0.5;
		if (ny > 0.92) {
			v.y += 0.008 * noise3(v.x * 5, seed, v.z * 5);
		}
	});
	paintVertices(geo, (v, c) => {
		const ny = v.y / height;
		const rNorm = Math.hypot(v.x, v.z) / radius;
		// Golden-amber outer crust fading into warm toasted buttery crumb on top
		const isTop = smoothstep(0.86, 0.98, ny) * (1 - smoothstep(0.82, 1.0, rNorm));
		const crustCol = new THREE.Color('#C46F18').lerp(new THREE.Color('#D88A2C'), smoothstep(0.0, 0.7, ny));
		const crumbCol = new THREE.Color('#F5DC9F');
		c.copy(crustCol).lerp(crumbCol, isTop);
	});
	geo.computeVertexNormals();
	const bun = mesh(geo, mats.matte);
	bun.receiveShadow = true;
	g.add(bun);

	// Creamy house burger sauce pooled on the toasted heel
	const sauceGeo = smooth(new THREE.CylinderGeometry(radius * 0.84, radius * 0.88, 0.032, 48, 2));
	eachVertex(sauceGeo, (v) => {
		const a = Math.atan2(v.z, v.x);
		const wave = 1 + 0.08 * Math.sin(a * 5 + seed) + 0.05 * noise3(v.x * 3, seed, v.z * 3);
		v.x *= wave;
		v.z *= wave;
		v.y += height + 0.01;
	});
	sauceGeo.computeVertexNormals();
	const sauce = mesh(sauceGeo, mats.pinkSauce);
	sauce.receiveShadow = true;
	g.add(sauce);

	return g;
}

/** Thick flame-seared spiced beef patty (origin at bottom y = 0, height ~0.30). */
export function burgerPatty(mats, { radius = 1.04, height = 0.30, seed = 2 } = {}) {
	const geo = smooth(new THREE.CylinderGeometry(radius, radius * 0.98, height, 72, 16));
	eachVertex(geo, (v) => {
		const ny = (v.y + height * 0.5) / height;
		const r = Math.hypot(v.x, v.z);
		const a = Math.atan2(v.z, v.x);
		const bulge = Math.sin(ny * Math.PI) * 0.085;
		const lump = 0.045 * fbm(Math.cos(a) * 2.2 + seed, ny * 3.2, Math.sin(a) * 2.2, 4);
		const edgeCrumb = 0.028 * noise3(v.x * 7 + seed, v.y * 8, v.z * 7);
		const scale = 1 + bulge + lump + edgeCrumb;
		v.x *= scale;
		v.z *= scale;
		// Slight domed char top + organic dimpling
		const dome = (1 - Math.min(1, (r / radius) ** 2)) * 0.035;
		v.y += height * 0.5 + (ny > 0.5 ? dome : 0) + 0.016 * noise3(v.x * 5, v.z * 5, seed * 2);
	});
	geo.computeVertexNormals();
	const m = mesh(geo, mats.patty);
	m.receiveShadow = true;
	return m;
}

/** Square aged cheddar slice with morphTarget[0] that drapes over the hot patty rim. */
export function burgerCheese(mats, { halfSize = 0.94, pattyR = 1.04, drape = 0.24, seed = 3 } = {}) {
	const meltPos = [];
	const geo = grid(
		34,
		34,
		(u, v) => {
			const x = (u - 0.5) * 2 * halfSize;
			const z = (v - 0.5) * 2 * halfSize;
			const r = Math.hypot(x, z);
			const over = Math.max(0, r - pattyR * 0.84);
			const n = 0.01 * noise3(x * 4 + seed, z * 4, seed);
			// Target melted position: center hugs patty top, corners droop smoothly down the side
			const pull = smoothstep(0, 0.42, over);
			const mx = x * (1 - pull * 0.07);
			const mz = z * (1 - pull * 0.07);
			const my = 0.012 + n - pull * drape - over * 0.18;
			meltPos.push(mx, my, mz);
			// Flat unmelted slice hovering slightly stiff before melting
			const fy = 0.038 + n * 0.5 + 0.018 * (over / 0.45);
			return [x, fy, z, u, v];
		},
		new THREE.Vector3(0, 1, 0)
	);
	const tmp = new THREE.BufferGeometry();
	tmp.setIndex(geo.index);
	tmp.setAttribute('position', new THREE.Float32BufferAttribute(meltPos, 3));
	tmp.computeVertexNormals();
	geo.morphAttributes.position = [tmp.attributes.position.clone()];
	geo.morphAttributes.normal = [tmp.attributes.normal.clone()];
	tmp.dispose();

	const m = new THREE.Mesh(geo, mats.cheeseDS);
	m.morphTargetInfluences = [0];
	m.rotation.y = Math.PI * 0.25; // Rotate 45° so golden cheddar corners peek out dramatically
	m.castShadow = true;
	m.receiveShadow = true;
	return m;
}

/** Ruffled fresh butterhead lettuce leaf collar. */
export function burgerLettuce(mats, { radius = 1.12, seed = 4 } = {}) {
	const g = new THREE.Group();
	const leaves = 6;
	const r = rng(seed);
	for (let i = 0; i < leaves; i++) {
		const a0 = (i / leaves) * Math.PI * 2 + (r() - 0.5) * 0.25;
		const geo = smooth(new THREE.CircleGeometry(radius * 0.62, 28));
		geo.rotateX(-Math.PI / 2);
		eachVertex(geo, (v) => {
			const dist = Math.hypot(v.x, v.z) / (radius * 0.62);
			const ang = Math.atan2(v.z, v.x);
			const ruffle = Math.sin(ang * 7 + i * 1.9) * 0.065 * dist ** 1.4;
			const curl = 0.045 * dist ** 2 + 0.03 * noise3(v.x * 4 + i, seed, v.z * 4);
			v.y += ruffle + curl;
			v.x *= 1 + 0.12 * Math.sin(ang * 5 + i);
			v.z *= 1 + 0.12 * Math.cos(ang * 4 - i);
		});
		paintVertices(geo, (v, c) => {
			const dist = Math.min(1, Math.hypot(v.x, v.z) / (radius * 0.65));
			c.set('#8ED14F').lerp(new THREE.Color('#2E7D22'), smoothstep(0.15, 0.95, dist));
		});
		geo.computeVertexNormals();
		const leaf = mesh(geo, mats.veg);
		leaf.position.set(Math.cos(a0) * 0.42, (i % 2) * 0.018, Math.sin(a0) * 0.42);
		leaf.rotation.y = a0;
		leaf.receiveShadow = true;
		g.add(leaf);
	}
	return g;
}

/** Glossy ruby-red heirloom tomato slice. */
export function burgerTomato(mats, { radius = 0.56, height = 0.072, seed = 5 } = {}) {
	const geo = smooth(new THREE.CylinderGeometry(radius, radius * 0.98, height, 40, 3));
	eachVertex(geo, (v) => {
		const a = Math.atan2(v.z, v.x);
		const k = 1 + 0.03 * Math.sin(a * 3 + seed) + 0.015 * noise3(v.x * 4, seed, v.z * 4);
		v.x *= k;
		v.z *= k;
		v.y += height * 0.5;
	});
	paintVertices(geo, (v, c) => {
		const rNorm = Math.hypot(v.x, v.z) / radius;
		// Deep crimson skin edge, translucent juicy seed ring, brighter core
		const core = new THREE.Color('#E6452E');
		const ring = new THREE.Color('#B51A12');
		const skin = new THREE.Color('#8F120C');
		c.copy(core).lerp(ring, smoothstep(0.25, 0.72, rNorm)).lerp(skin, smoothstep(0.84, 1.0, rNorm));
	});
	geo.computeVertexNormals();
	const m = mesh(geo, mats.glossy);
	m.receiveShadow = true;
	return m;
}

/** Crinkle-cut dill pickle chip. */
export function burgerPickle(mats, { radius = 0.25, height = 0.048, seed = 6 } = {}) {
	const geo = smooth(new THREE.CylinderGeometry(radius, radius, height, 28, 3));
	eachVertex(geo, (v) => {
		v.y += height * 0.5 + Math.sin(v.x * 38 + seed) * 0.008;
	});
	paintVertices(geo, (v, c) => {
		const rNorm = Math.hypot(v.x, v.z) / radius;
		c.set('#A7C957').lerp(new THREE.Color('#386621'), smoothstep(0.62, 1.0, rNorm));
	});
	geo.computeVertexNormals();
	const m = mesh(geo, mats.veg);
	m.receiveShadow = true;
	return m;
}

/** Glossy domed brioche top crown speckled with toasted sesame seeds (bottom at y = 0). */
export function burgerBunCrown(mats, { radius = 0.97, height = 0.50, seed = 7 } = {}) {
	const g = new THREE.Group();
	const geo = smooth(new THREE.SphereGeometry(1, 64, 32, 0, Math.PI * 2, 0, Math.PI * 0.56));
	eachVertex(geo, (v) => {
		const yRaw = Math.max(0, v.y);
		const rimLip = smoothstep(0.18, 0, yRaw) * 0.04;
		const organic = 1 + rimLip + 0.016 * noise3(v.x * 2.5 + seed, v.y * 3, v.z * 2.5);
		v.x *= radius * organic;
		v.z *= radius * organic;
		v.y = Math.pow(yRaw, 0.86) * height;
	});
	geo.computeVertexNormals();
	const dome = mesh(geo, mats.brioche);
	dome.receiveShadow = true;
	g.add(dome);

	// Bottom flat cut cap so the crown looks solid while dropping in mid-air
	const capGeo = new THREE.CircleGeometry(radius * 0.96, 48);
	capGeo.rotateX(Math.PI / 2);
	const cap = mesh(capGeo, mats.crumb, false);
	cap.position.y = 0.008;
	g.add(cap);

	// Toasted sesame seeds aligned cleanly to the brioche dome normal
	const seedGeo = new THREE.SphereGeometry(0.022, 8, 6);
	seedGeo.scale(1.65, 0.55, 0.95);
	const count = 64;
	const im = new THREE.InstancedMesh(seedGeo, mats.sesame, count);
	const r = rng(seed + 19);
	const up = new THREE.Vector3(0, 1, 0);
	const norm = new THREE.Vector3();
	const pos = new THREE.Vector3();
	const qAlign = new THREE.Quaternion();
	const qSpin = new THREE.Quaternion();
	const sc = new THREE.Vector3();
	const m4 = new THREE.Matrix4();

	for (let i = 0; i < count; i++) {
		// Golden-angle spiral distribution on upper 72% of dome
		const frac = (i + 0.5) / count;
		const phi = Math.acos(1 - frac * 0.62) * (0.92 + r() * 0.14);
		const theta = i * 2.39996 + (r() - 0.5) * 0.25;
		const sinP = Math.sin(phi);
		const cosP = Math.cos(phi);
		const x = sinP * Math.cos(theta) * radius * 0.995;
		const z = sinP * Math.sin(theta) * radius * 0.995;
		const y = Math.pow(Math.max(0.01, cosP), 0.86) * height + 0.006;

		pos.set(x, y, z);
		norm.set(x / radius, (cosP / height) * 1.05, z / radius).normalize();
		qAlign.setFromUnitVectors(up, norm);
		qSpin.setFromAxisAngle(up, r() * Math.PI * 2);
		qAlign.multiply(qSpin);
		const s = 0.8 + r() * 0.42;
		sc.set(s, s, s);
		m4.compose(pos, qAlign, sc);
		im.setMatrixAt(i, m4);
	}
	im.instanceMatrix.needsUpdate = true;
	im.castShadow = true;
	g.add(im);

	return g;
}

/** Rounded-rectangle XZ ring points (CCW from +Y) for watertight boat lofting. */
function roundedRectRing(hx, hz, cr, segsPerCorner = 6) {
	const r = Math.min(cr, hx * 0.45, hz * 0.45);
	const corners = [
		[hx - r, hz - r, 0, Math.PI * 0.5],
		[-hx + r, hz - r, Math.PI * 0.5, Math.PI],
		[-hx + r, -hz + r, Math.PI, Math.PI * 1.5],
		[hx - r, -hz + r, Math.PI * 1.5, Math.PI * 2],
	];
	const pts = [];
	for (const [cx, cz, a0, a1] of corners) {
		for (let s = 0; s <= segsPerCorner; s++) {
			const a = a0 + ((a1 - a0) * s) / segsPerCorner;
			pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
		}
	}
	pts.push(pts[0]);
	return pts;
}

/**
 * Watertight single-mesh trapezoidal kraft street-food boat with rolled rim
 * and neatly fitted cream greaseproof parchment liner (resting base at y = 0).
 */
export function kraftTray(mats, { bw = 1.50, bd = 1.06, tw = 1.94, td = 1.44, h = 0.56, wallT = 0.048 } = {}) {
	const g = new THREE.Group();

	// Continuous lofted profile: outer bottom → outer sloped walls → rolled rim → inner sloped walls → inner floor
	const stations = [
		[0.01, 0.01, 0.0, 0.005, 0.72],
		[bw * 0.5 - 0.03, bd * 0.5 - 0.03, 0.0, 0.10, 0.76],
		[bw * 0.5, bd * 0.5, 0.03, 0.12, 0.86],
		[tw * 0.5, td * 0.5, h - 0.02, 0.14, 1.0],
		[tw * 0.5 - 0.01, td * 0.5 - 0.01, h, 0.13, 1.04],
		[tw * 0.5 - wallT, td * 0.5 - wallT, h, 0.11, 0.98],
		[tw * 0.5 - wallT, td * 0.5 - wallT, h - 0.02, 0.11, 0.88],
		[bw * 0.5 - wallT, bd * 0.5 - wallT, 0.055, 0.09, 0.70],
		[0.01, 0.01, 0.055, 0.005, 0.66],
	];

	const segs = 6;
	const rings = stations.map(([hx, hz, y, cr, shade]) => ({
		pts: roundedRectRing(hx, hz, cr, segs),
		y,
		shade,
	}));
	const ringLen = rings[0].pts.length;
	const pos = [];
	const uv = [];
	const col = [];
	const baseKraft = C('#C2925A');
	const creaseKraft = C('#8F6132');
	const tmpCol = new THREE.Color();

	for (let j = 0; j < rings.length; j++) {
		const { pts, y, shade } = rings[j];
		const vCoord = j / (rings.length - 1);
		for (let i = 0; i < ringLen; i++) {
			const [x, z] = pts[i];
			pos.push(x, y, z);
			uv.push(i / (ringLen - 1), vCoord);
			const grain = noise3(x * 6, y * 6, z * 6) * 0.04;
			tmpCol.copy(creaseKraft).lerp(baseKraft, clamp01(shade + grain));
			col.push(tmpCol.r, tmpCol.g, tmpCol.b);
		}
	}

	const index = [];
	for (let j = 0; j < rings.length - 1; j++) {
		for (let i = 0; i < ringLen - 1; i++) {
			const a = j * ringLen + i;
			const b = a + 1;
			const c = (j + 1) * ringLen + i;
			const d = c + 1;
			// Outward-facing CCW winding verified along front, rim, inner wall & floor
			index.push(a, c, b, b, c, d);
		}
	}

	const boatGeo = new THREE.BufferGeometry();
	boatGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	boatGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
	boatGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
	boatGeo.setIndex(index);
	boatGeo.computeVertexNormals();

	const boat = mesh(boatGeo, mats.kraftBoat);
	boat.receiveShadow = true;
	g.add(boat);

	// Fitted cream greaseproof parchment liner tucked strictly inside the kraft walls
	const inset = wallT + 0.014;
	const linerStations = [
		[0.01, 0.01, 0.064, 0.005],
		[bw * 0.5 - inset, bd * 0.5 - inset, 0.064, 0.08],
		[tw * 0.5 - inset, td * 0.5 - inset, h - 0.01, 0.10],
		[tw * 0.5 - inset + 0.025, td * 0.5 - inset + 0.025, h + 0.055, 0.11],
	];
	const lRings = linerStations.map(([hx, hz, y, cr], idx) => {
		const pts = roundedRectRing(hx, hz, cr, segs);
		return pts.map(([x, z]) => {
			if (idx < 3) return [x, y, z];
			// Gentle parchment peak at the 4 corners, zero overhang outside cardboard walls
			const corner = smoothstep(0.55, 0.98, Math.abs(x) / (tw * 0.5)) * smoothstep(0.55, 0.98, Math.abs(z) / (td * 0.5));
			const crinkle = 0.012 * noise3(x * 5, 2.1, z * 5);
			return [x, y + corner * 0.055 + crinkle, z];
		});
	});
	const lPos = [];
	const lUv = [];
	const lIdx = [];
	for (let j = 0; j < lRings.length; j++) {
		for (let i = 0; i < ringLen; i++) {
			const [x, y, z] = lRings[j][i];
			lPos.push(x, y, z);
			lUv.push(i / (ringLen - 1), j / (lRings.length - 1));
		}
	}
	for (let j = 0; j < lRings.length - 1; j++) {
		for (let i = 0; i < ringLen - 1; i++) {
			const a = j * ringLen + i;
			const b = a + 1;
			const c = (j + 1) * ringLen + i;
			const d = c + 1;
			lIdx.push(a, b, c, b, d, c);
		}
	}
	const linerGeo = new THREE.BufferGeometry();
	linerGeo.setAttribute('position', new THREE.Float32BufferAttribute(lPos, 3));
	linerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lUv, 2));
	linerGeo.setIndex(lIdx);
	linerGeo.computeVertexNormals();

	const linerMat = mats.aioli.clone();
	linerMat.color = C('#FAF4E4');
	linerMat.roughness = 0.84;
	linerMat.clearcoat = 0.04;
	linerMat.side = THREE.DoubleSide;
	const liner = mesh(linerGeo, linerMat, false);
	liner.receiveShadow = true;
	g.add(liner);

	return g;
}

function clamp01(v) {
	return Math.max(0, Math.min(1, v));
}

/** Single sculpted golden crinkle-cut fry with crispy browned tips. */
export function crinkleFry(mats, { length = 0.72, thickness = 0.095, seed = 1 } = {}) {
	const geo = smooth(new THREE.BoxGeometry(length, thickness, thickness, 14, 2, 2));
	const bend = (rng(seed)() - 0.5) * 0.12;
	eachVertex(geo, (v) => {
		const t = v.x / (length * 0.5); // -1..1
		const crinkle = Math.sin(v.x * 34 + seed) * 0.011;
		v.y += crinkle + bend * t * t;
		v.z += Math.cos(v.x * 34 + seed) * 0.008;
		const taper = 1 - smoothstep(0.75, 1.0, Math.abs(t)) * 0.14;
		v.y *= taper;
		v.z *= taper;
	});
	paintVertices(geo, (v, c) => {
		const tip = smoothstep(0.58, 1.0, Math.abs(v.x) / (length * 0.5));
		const n = noise3(v.x * 8 + seed, v.y * 8, v.z * 8) * 0.5 + 0.5;
		c.set('#F2C249').lerp(new THREE.Color('#C57618'), tip * 0.72 + n * 0.18);
	});
	geo.computeVertexNormals();
	const m = mesh(geo, mats.potato);
	m.receiveShadow = true;
	return m;
}

/** Crisp hollow green jalapeño ring. */
export function jalapenoRing(mats, { radius = 0.12, seed = 1 } = {}) {
	const geo = smooth(new THREE.TorusGeometry(radius, 0.032, 8, 20));
	geo.rotateX(Math.PI / 2);
	eachVertex(geo, (v) => {
		const k = 1 + 0.09 * noise3(v.x * 10 + seed, seed, v.z * 10);
		v.x *= k;
		v.z *= k;
	});
	paintVertices(geo, (v, c) => {
		const rNorm = Math.hypot(v.x, v.z) / (radius + 0.032);
		c.set('#96C951').lerp(new THREE.Color('#1E5E1D'), smoothstep(0.65, 1.0, rNorm));
	});
	geo.computeVertexNormals();
	const m = mesh(geo, mats.veg);
	m.receiveShadow = true;
	return m;
}

/* ---------------------------------------------------------------------------
   Warm Farm-Brown Interactive Eggs (Cracking Physics + Option A: Baker's Magic)
   ------------------------------------------------------------------------ */
export const EGG_CRACK_CONFIG = {
	minImpactSpeed: 0.85,  // Minimum relative speed to cause a crack (gentle grazes bounce intact)
	hitCooldown: 0.16,     // Seconds between crack hits on the same egg (prevents multi-frame double counts)
	crackStrength: 0.34,   // Base damage per normalized hit (1.0 = full shatter)
	crackSize: 1.0,        // Multiplier for crack radius, branch length & fissure thickness
	comboWindow: 1.8,      // Quick-succession window (seconds) where consecutive hits escalate
	comboStep: 0.45,       // +45% extra damage & crack spread per consecutive quick hit
	breakThreshold: 1.0,   // Accumulated damage needed to split the shell wide open
	respawnDelay: 4.2,     // Seconds after breaking before a fresh egg pops back into orbit
};

const EGG_PALETTES = {
	warm: { top: '#D49A6A', mid: '#BA7847', bot: '#9E5D30', darkDot: 'rgba(72, 34, 14, 0.38)', lightDot: 'rgba(250, 236, 214, 0.30)' },
	deep: { top: '#C48152', mid: '#A46236', bot: '#874B24', darkDot: 'rgba(58, 24, 10, 0.42)', lightDot: 'rgba(248, 232, 206, 0.26)' },
	speckled: { top: '#DCB084', mid: '#C58A59', bot: '#AA6B3D', darkDot: 'rgba(84, 40, 16, 0.48)', lightDot: 'rgba(252, 242, 224, 0.36)' },
};

const eggClamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const eggSmooth = (a, b, x) => {
	const t = eggClamp((x - a) / (b - a));
	return t * t * (3 - 2 * t);
};

function eggPosAt(theta, phi, rx, ry) {
	const c = Math.cos(phi);
	const s = Math.sin(phi);
	const taper = 1 - 0.16 * c - 0.04 * c * c;
	const r = s * rx * taper;
	return [r * Math.cos(theta), c * ry, r * Math.sin(theta)];
}

function eggNormalAt(theta, phi, rx, ry) {
	if (phi < 1e-4) return [0, 1, 0];
	if (phi > Math.PI - 1e-4) return [0, -1, 0];
	const eps = 1e-4;
	const a = eggPosAt(theta + eps, phi, rx, ry);
	const b = eggPosAt(theta - eps, phi, rx, ry);
	const c = eggPosAt(theta, phi + eps, rx, ry);
	const d = eggPosAt(theta, phi - eps, rx, ry);
	const dth = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
	const dph = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
	const nx = dth[1] * dph[2] - dth[2] * dph[1];
	const ny = dth[2] * dph[0] - dth[0] * dph[2];
	const nz = dth[0] * dph[1] - dth[1] * dph[0];
	const len = Math.hypot(nx, ny, nz) || 1;
	return [nx / len, ny / len, nz / len];
}

/**
 * Builds one pre-split jagged eggshell half (outer shell, cream inner lining, and rim wall).
 * Uses analytical intact-egg normals on the outer surface so top & bottom halves look seamless until cracked.
 */
function buildEggHalfGeometries(isTop, seamFn, rx, ry, thickness = 0.013) {
	const NU = 48;
	const NV = 18;
	const row = NU + 1;

	const outPos = [];
	const outNorm = [];
	const outUv = [];
	const inPos = [];
	const inNorm = [];
	const inUv = [];

	for (let j = 0; j <= NV; j++) {
		const vj = j / NV;
		for (let i = 0; i <= NU; i++) {
			const u = i / NU;
			const theta = u * Math.PI * 2;
			const seamPhi = seamFn(theta);
			const phi = isTop ? vj * seamPhi : seamPhi + vj * (Math.PI - seamPhi);
			const [x, y, z] = eggPosAt(theta, phi, rx, ry);
			const [nx, ny, nz] = eggNormalAt(theta, phi, rx, ry);
			const uvV = 1 - phi / Math.PI;

			outPos.push(x, y, z);
			outNorm.push(nx, ny, nz);
			outUv.push(u, uvV);

			inPos.push(x - nx * thickness, y - ny * thickness, z - nz * thickness);
			inNorm.push(-nx, -ny, -nz);
			inUv.push(u, uvV);
		}
	}

	const outIdx = [];
	const inIdx = [];
	for (let j = 0; j < NV; j++) {
		for (let i = 0; i < NU; i++) {
			const a = j * row + i;
			const b = a + 1;
			const c = a + row;
			const d = c + 1;
			outIdx.push(a, b, c, b, d, c);
			inIdx.push(a, c, b, b, c, d);
		}
	}

	const outerGeo = new THREE.BufferGeometry();
	outerGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
	outerGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
	outerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
	outerGeo.setIndex(outIdx);

	const innerGeo = new THREE.BufferGeometry();
	innerGeo.setAttribute('position', new THREE.Float32BufferAttribute(inPos, 3));
	innerGeo.setAttribute('normal', new THREE.Float32BufferAttribute(inNorm, 3));
	innerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(inUv, 2));
	innerGeo.setIndex(inIdx);

	// Thin jagged eggshell thickness wall along the equatorial fracture seam
	const rimPos = [];
	const rimIdx = [];
	for (let i = 0; i <= NU; i++) {
		const u = i / NU;
		const theta = u * Math.PI * 2;
		const phi = seamFn(theta);
		const [x, y, z] = eggPosAt(theta, phi, rx, ry);
		const [nx, ny, nz] = eggNormalAt(theta, phi, rx, ry);
		rimPos.push(x, y, z);
		rimPos.push(x - nx * thickness, y - ny * thickness, z - nz * thickness);
	}
	for (let i = 0; i < NU; i++) {
		const a = i * 2;
		const b = a + 1;
		const c = a + 2;
		const d = a + 3;
		if (isTop) rimIdx.push(a, b, c, b, d, c);
		else rimIdx.push(a, c, b, b, c, d);
	}
	const rimGeo = new THREE.BufferGeometry();
	rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(rimPos, 3));
	rimGeo.setIndex(rimIdx);
	rimGeo.computeVertexNormals();

	return { outerGeo, innerGeo, rimGeo };
}

/** Paints the warm farm-brown speckled shell base onto color & bump canvases. */
function paintFarmEggBase(colorCtx, bumpCtx, W, H, seed, palette) {
	const r = rng(seed * 17 + 5);

	// Subtle warm farm-brown vertical tonal gradient
	const grad = colorCtx.createLinearGradient(0, 0, 0, H);
	grad.addColorStop(0, palette.top);
	grad.addColorStop(0.55, palette.mid);
	grad.addColorStop(1, palette.bot);
	colorCtx.fillStyle = grad;
	colorCtx.fillRect(0, 0, W, H);

	// Neutral eggshell micro-grain bump base
	bumpCtx.fillStyle = '#828282';
	bumpCtx.fillRect(0, 0, W, H);

	// Soft organic mottling clouds (wrapped horizontally across the UV seam)
	for (let i = 0; i < 42; i++) {
		const x = r() * W;
		const y = r() * H;
		const rad = 10 + r() * 26;
		const fill = r() < 0.55 ? 'rgba(92, 46, 18, 0.08)' : 'rgba(246, 214, 178, 0.09)';
		for (const ox of [-W, 0, W]) {
			const g = colorCtx.createRadialGradient(x + ox, y, 0, x + ox, y, rad);
			g.addColorStop(0, fill);
			g.addColorStop(1, 'rgba(0,0,0,0)');
			colorCtx.fillStyle = g;
			colorCtx.beginPath();
			colorCtx.arc(x + ox, y, rad, 0, Math.PI * 2);
			colorCtx.fill();
		}
	}

	// Natural dark-umber & calcium speckles + tiny eggshell pores on bump
	for (let i = 0; i < 260; i++) {
		const x = r() * W;
		const y = r() * H;
		const rad = 0.5 + r() * r() * 2.1;
		colorCtx.fillStyle = r() < 0.72 ? palette.darkDot : palette.lightDot;
		bumpCtx.fillStyle = r() < 0.5 ? '#727272' : '#949494';
		for (const ox of [-W, 0, W]) {
			if (x + ox < -rad || x + ox > W + rad) continue;
			colorCtx.beginPath();
			colorCtx.arc(x + ox, y, rad, 0, Math.PI * 2);
			colorCtx.fill();
			bumpCtx.beginPath();
			bumpCtx.arc(x + ox, y, rad * 0.9, 0, Math.PI * 2);
			bumpCtx.fill();
		}
	}
}

/** Paints realistic branching cracks with chipped white calcium edges + 3D bump grooves. */
function paintEggCrack(colorCtx, bumpCtx, W, H, u, vCanvas, intensity, sizeMult, combo, seed) {
	const r = rng(Math.floor(seed * 997 + combo * 131 + u * 500 + vCanvas * 500));
	const cx = u * W;
	const cy = eggClamp(vCanvas, 0.08, 0.92) * H;
	const scale = Math.max(0.35, sizeMult) * (0.72 + intensity * 0.85 + (combo - 1) * 0.25);

	// Helper to stroke a polyline wrapped horizontally across the sphere UV seam
	const drawPoly = (pts, width, colorStyle, bumpStyle) => {
		for (const ox of [-W, 0, W]) {
			colorCtx.beginPath();
			bumpCtx.beginPath();
			pts.forEach(([px, py], idx) => {
				const x = px + ox;
				const y = eggClamp(py, 2, H - 2);
				if (idx === 0) {
					colorCtx.moveTo(x, y);
					bumpCtx.moveTo(x, y);
				} else {
					colorCtx.lineTo(x, y);
					bumpCtx.lineTo(x, y);
				}
			});
			// Pale cream calcium chip edge underneath brown shell
			colorCtx.strokeStyle = 'rgba(250, 240, 224, 0.58)';
			colorCtx.lineWidth = width + 1.5;
			colorCtx.lineCap = 'round';
			colorCtx.lineJoin = 'round';
			colorCtx.stroke();

			// Crisp dark fissure
			colorCtx.strokeStyle = colorStyle;
			colorCtx.lineWidth = width;
			colorCtx.stroke();

			// Deep crevice groove on bump map
			bumpCtx.strokeStyle = bumpStyle;
			bumpCtx.lineWidth = width + 1.2;
			bumpCtx.lineCap = 'round';
			bumpCtx.lineJoin = 'round';
			bumpCtx.stroke();
		}
	};

	// Impact dent hub
	const hubR = (3.0 + intensity * 4.5) * Math.sqrt(Math.max(0.4, sizeMult));
	for (const ox of [-W, 0, W]) {
		colorCtx.fillStyle = 'rgba(250, 240, 224, 0.45)';
		colorCtx.beginPath();
		colorCtx.arc(cx + ox, cy, hubR + 1.1, 0, Math.PI * 2);
		colorCtx.fill();

		colorCtx.fillStyle = 'rgba(38, 15, 5, 0.88)';
		colorCtx.beginPath();
		colorCtx.arc(cx + ox, cy, hubR * 0.72, 0, Math.PI * 2);
		colorCtx.fill();

		bumpCtx.fillStyle = '#121212';
		bumpCtx.beginPath();
		bumpCtx.arc(cx + ox, cy, hubR, 0, Math.PI * 2);
		bumpCtx.fill();
	}

	// Radiating jagged main branches + secondary spiderweb forks
	const branchCount = Math.min(10, Math.round((4 + intensity * 4 + combo * 1.4) * Math.min(1.4, Math.sqrt(sizeMult))));
	const maxLen = Math.min(W * 0.42, (22 + intensity * 30) * scale);

	for (let b = 0; b < branchCount; b++) {
		let ang = (b / branchCount) * Math.PI * 2 + (r() - 0.5) * 0.55;
		const segs = 4 + Math.floor(r() * 4);
		const segLen = (maxLen / segs) * (0.65 + r() * 0.65);
		const pts = [[cx, cy]];
		let px = cx;
		let py = cy;

		for (let s = 0; s < segs; s++) {
			ang += (r() - 0.5) * 0.72;
			px += Math.cos(ang) * segLen;
			py += Math.sin(ang) * segLen * 0.85;
			pts.push([px, py]);

			// Fork a hairline sub-crack partway along longer branches
			if (s >= 1 && s < segs - 1 && r() < 0.52 + combo * 0.1) {
				const fAng = ang + (r() < 0.5 ? 1 : -1) * (0.5 + r() * 0.55);
				const fLen = segLen * (0.65 + r() * 0.75);
				const fx = px + Math.cos(fAng) * fLen;
				const fy = py + Math.sin(fAng) * fLen * 0.85;
				const fx2 = fx + Math.cos(fAng + (r() - 0.5) * 0.6) * fLen * 0.65;
				const fy2 = fy + Math.sin(fAng + (r() - 0.5) * 0.6) * fLen * 0.55;
				drawPoly(
					[
						[px, py],
						[fx, fy],
						[fx2, fy2],
					],
					Math.max(0.8, (1.1 + intensity * 0.6) * Math.min(1.5, sizeMult)),
					'rgba(48, 20, 7, 0.82)',
					'#222222'
				);
			}
		}

		drawPoly(
			pts,
			Math.max(1.1, (1.5 + intensity * 1.15) * Math.min(1.6, sizeMult)),
			'rgba(32, 12, 4, 0.94)',
			'#101010'
		);
	}
}

/**
 * Interactive warm farm-brown egg with pre-split jagged shell, dynamic Canvas crack painting,
 * rapid-hit combo escalation, and Option A (Baker's Magic) post-break yolk-to-cake absorption.
 *
 * Returns a THREE.Group whose `userData.egg` exposes the lifecycle controller.
 */
export function farmEgg(mats, { size = 1.0, seed = 101, tone = 'warm', config = {} } = {}) {
	const cfg = { ...EGG_CRACK_CONFIG, ...config };
	const palette = EGG_PALETTES[tone] || EGG_PALETTES.warm;
	const rx = 0.215 * size;
	const ry = 0.285 * size;

	const seamPhase = seed * 1.37;
	const seamFn = (th) =>
		Math.PI * 0.5 +
		0.11 * Math.sin(5 * th + seamPhase) +
		0.06 * Math.sin(9 * th - 1.3 * seamPhase) +
		0.035 * Math.cos(13 * th + 0.7 * seamPhase);

	const topGeos = buildEggHalfGeometries(true, seamFn, rx, ry);
	const botGeos = buildEggHalfGeometries(false, seamFn, rx, ry);

	// Per-egg dynamic CanvasTexture pair (only updated on actual crack hits)
	const W = 256;
	const H = 256;
	const colorCanvas = document.createElement('canvas');
	colorCanvas.width = W;
	colorCanvas.height = H;
	const colorCtx = colorCanvas.getContext('2d');

	const bumpCanvas = document.createElement('canvas');
	bumpCanvas.width = W;
	bumpCanvas.height = H;
	const bumpCtx = bumpCanvas.getContext('2d');

	paintFarmEggBase(colorCtx, bumpCtx, W, H, seed, palette);

	const colorTex = new THREE.CanvasTexture(colorCanvas);
	colorTex.colorSpace = THREE.SRGBColorSpace;
	colorTex.wrapS = THREE.RepeatWrapping;
	colorTex.anisotropy = 4;

	const bumpTex = new THREE.CanvasTexture(bumpCanvas);
	bumpTex.colorSpace = THREE.NoColorSpace;
	bumpTex.wrapS = THREE.RepeatWrapping;
	bumpTex.anisotropy = 4;

	const shellMat = new THREE.MeshPhysicalMaterial({
		map: colorTex,
		bumpMap: bumpTex,
		bumpScale: 0.022,
		roughness: 0.44,
		metalness: 0,
		clearcoat: 0.24,
		clearcoatRoughness: 0.36,
		sheen: 0.16,
		sheenColor: C('#F4D9BD'),
	});

	const makeHalfGroup = (geos) => {
		const g = new THREE.Group();
		const outer = new THREE.Mesh(geos.outerGeo, shellMat);
		const inner = new THREE.Mesh(geos.innerGeo, mats.eggInner);
		const rim = new THREE.Mesh(geos.rimGeo, mats.eggInner);
		outer.castShadow = true;
		outer.receiveShadow = true;
		inner.castShadow = true;
		inner.receiveShadow = true;
		g.add(outer, inner, rim);
		return g;
	};

	// Intact/cracked root (kept tight inside egg bounds so hero's Box3 radius is exact)
	const root = new THREE.Group();
	const intactTop = makeHalfGroup(topGeos);
	const intactBot = makeHalfGroup(botGeos);
	root.add(intactTop, intactBot);

	// World-space Baker's Magic FX pool (added to scene by hero() for free world motion)
	const fxGroup = new THREE.Group();
	fxGroup.visible = false;

	const fxTop = makeHalfGroup(topGeos);
	const fxBot = makeHalfGroup(botGeos);
	fxGroup.add(fxTop, fxBot);

	// Pooled shell shards (8 for break + 4 micro flecks for non-fatal crack puffs)
	const shardGeo = new THREE.TetrahedronGeometry(0.044 * size, 0);
	shardGeo.scale(1.25, 0.26, 0.95);
	const shards = Array.from({ length: 8 }, () => {
		const m = new THREE.Mesh(shardGeo, shellMat);
		m.visible = false;
		fxGroup.add(m);
		return { mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3() };
	});

	const flecks = Array.from({ length: 4 }, () => {
		const m = new THREE.Mesh(shardGeo, shellMat);
		m.visible = false;
		fxGroup.add(m);
		return { mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), age: 99, maxAge: 0.55 };
	});

	// Glossy golden yolk + silky translucent egg-white ribbon
	const yolkGeo = new THREE.SphereGeometry(0.118 * size, 28, 20);
	yolkGeo.scale(1.04, 0.92, 1.04);
	const yolk = new THREE.Mesh(yolkGeo, mats.eggYolk);
	yolk.visible = false;
	fxGroup.add(yolk);

	const whiteGeo = new THREE.SphereGeometry(0.165 * size, 24, 16);
	whiteGeo.scale(1.18, 0.62, 1.32);
	const whiteRibbon = new THREE.Mesh(whiteGeo, mats.eggWhite);
	whiteRibbon.visible = false;
	fxGroup.add(whiteRibbon);

	// Pooled golden baker's-magic shimmer motes (trail + absorption burst around cake)
	const moteGeo = new THREE.OctahedronGeometry(0.036 * size, 0);
	const moteColors = [0xffd875, 0xffe9a8, 0xfaf6e8, 0xf5a614];
	const motes = Array.from({ length: 14 }, (_, i) => {
		const mat = mats.eggGoldMote.clone();
		mat.color.setHex(moteColors[i % moteColors.length]);
		const m = new THREE.Mesh(moteGeo, mat);
		m.visible = false;
		fxGroup.add(m);
		return {
			mesh: m,
			mat,
			dir: new THREE.Vector3(),
			speed: 0,
			phase: i * 0.47,
			trailBias: i / 14,
		};
	});

	// Reusable scratch vectors (zero per-frame GC allocations)
	const invQuat = new THREE.Quaternion();
	const localDir = new THREE.Vector3();
	const upAxis = new THREE.Vector3();
	const tmpV = new THREE.Vector3();
	const ctrlPt = new THREE.Vector3();
	const arcPos = new THREE.Vector3();
	const breakOrigin = new THREE.Vector3();
	const emergePos = new THREE.Vector3();
	const burstCenter = new THREE.Vector3();
	const topVel = new THREE.Vector3();
	const botVel = new THREE.Vector3();
	const topSpin = new THREE.Vector3();
	const botSpin = new THREE.Vector3();
	const fxRand = rng(seed * 31 + 11);

	let state = 'intact'; // 'intact' | 'cracked' | 'broken' | 'respawning'
	let damage = 0;
	let combo = 0;
	let lastHitT = -99;
	let cooldown = 0;
	let breakAge = 0;
	let respawnAge = 0;
	let absorbed = false;
	let baseScale = 1;
	let tremor = 0;
	let fleckActive = false;

	const spawnCrackFlecks = (worldPos, worldNormal, scale) => {
		fxGroup.visible = true;
		fleckActive = true;
		for (let i = 0; i < flecks.length; i++) {
			const fl = flecks[i];
			fl.age = 0;
			fl.maxAge = 0.42 + fxRand() * 0.22;
			fl.mesh.visible = true;
			fl.mesh.position.copy(worldPos).addScaledVector(worldNormal, 0.08 * scale);
			fl.mesh.scale.setScalar((0.45 + fxRand() * 0.35) * scale);
			fl.vel.set(
				worldNormal.x * (1.4 + fxRand() * 1.4) + (fxRand() - 0.5) * 1.8,
				worldNormal.y * (1.2 + fxRand() * 1.2) + 0.9 + fxRand() * 1.1,
				worldNormal.z * (1.2 + fxRand() * 1.2) + (fxRand() - 0.5) * 1.5
			);
			fl.spin.set((fxRand() - 0.5) * 14, (fxRand() - 0.5) * 14, (fxRand() - 0.5) * 14);
		}
	};

	const triggerBreak = (worldPos, worldQuat, worldScale, eggVel, impactNormal) => {
		state = 'broken';
		breakAge = 0;
		absorbed = false;
		baseScale = worldScale;
		breakOrigin.copy(worldPos);
		emergePos.copy(worldPos).addScaledVector(impactNormal, 0.16 * worldScale);
		emergePos.y += 0.14 * worldScale;

		fxGroup.visible = true;
		fxTop.visible = true;
		fxBot.visible = true;
		fxTop.position.copy(worldPos);
		fxBot.position.copy(worldPos);
		fxTop.quaternion.copy(worldQuat);
		fxBot.quaternion.copy(worldQuat);
		fxTop.scale.setScalar(worldScale);
		fxBot.scale.setScalar(worldScale);

		// Pop the two jagged halves cleanly apart along the egg's local Y axis
		upAxis.set(0, 1, 0).applyQuaternion(worldQuat).normalize();
		topVel.copy(eggVel).multiplyScalar(0.28).addScaledVector(upAxis, 2.25).addScaledVector(impactNormal, 1.3);
		topVel.y += 1.4;
		botVel.copy(eggVel).multiplyScalar(0.28).addScaledVector(upAxis, -1.95).addScaledVector(impactNormal, 1.1);
		botVel.y += 0.65;
		topSpin.set((fxRand() - 0.5) * 9 + 4, (fxRand() - 0.5) * 8, (fxRand() - 0.5) * 9 - 3);
		botSpin.set((fxRand() - 0.5) * 9 - 4, (fxRand() - 0.5) * 8, (fxRand() - 0.5) * 9 + 3);

		// Scatter 8 curved shell shards outward from the fracture seam
		for (let i = 0; i < shards.length; i++) {
			const sh = shards[i];
			const a = (i / shards.length) * Math.PI * 2 + fxRand() * 0.4;
			sh.mesh.visible = true;
			sh.mesh.position.copy(worldPos);
			sh.mesh.scale.setScalar((0.65 + fxRand() * 0.55) * worldScale);
			sh.vel.set(
				Math.cos(a) * (1.8 + fxRand() * 1.8) + impactNormal.x * 1.1,
				1.2 + fxRand() * 2.1,
				Math.sin(a) * (1.6 + fxRand() * 1.6) + impactNormal.z * 0.9
			);
			sh.spin.set((fxRand() - 0.5) * 16, (fxRand() - 0.5) * 16, (fxRand() - 0.5) * 16);
		}

		// Reveal golden yolk + translucent egg-white ribbon at the split center
		yolk.visible = true;
		whiteRibbon.visible = true;
		yolk.position.copy(worldPos);
		whiteRibbon.position.copy(worldPos);
		yolk.scale.setScalar(0.001);
		whiteRibbon.scale.setScalar(0.001);

		// Prime golden shimmer motes for both trail & celebratory cake burst
		for (let i = 0; i < motes.length; i++) {
			const mt = motes[i];
			const phi = Math.acos(1 - 2 * ((i + 0.5) / motes.length));
			const th = i * 2.39996 + fxRand() * 0.4;
			mt.dir.set(Math.sin(phi) * Math.cos(th), Math.cos(phi) * 0.85 + 0.2, Math.sin(phi) * Math.sin(th)).normalize();
			mt.speed = 1.05 + fxRand() * 0.95;
			mt.mesh.visible = false;
			mt.mat.opacity = 0;
		}
	};

	const reset = () => {
		state = 'intact';
		damage = 0;
		combo = 0;
		lastHitT = -99;
		cooldown = 0;
		breakAge = 0;
		respawnAge = 0;
		absorbed = false;
		tremor = 0;
		fleckActive = false;

		intactTop.position.set(0, 0, 0);
		intactBot.position.set(0, 0, 0);
		intactTop.rotation.set(0, 0, 0);
		intactBot.rotation.set(0, 0, 0);

		fxTop.visible = false;
		fxBot.visible = false;
		yolk.visible = false;
		whiteRibbon.visible = false;
		shards.forEach((s) => (s.mesh.visible = false));
		flecks.forEach((f) => {
			f.mesh.visible = false;
			f.age = 99;
		});
		motes.forEach((m) => (m.mesh.visible = false));
		fxGroup.visible = false;

		paintFarmEggBase(colorCtx, bumpCtx, W, H, seed, palette);
		colorTex.needsUpdate = true;
		bumpTex.needsUpdate = true;
	};

	const controller = {
		config: cfg,
		fxGroup,
		get state() {
			return state;
		},
		get damage() {
			return damage;
		},
		get combo() {
			return combo;
		},
		isCollidable() {
			return state === 'intact' || state === 'cracked';
		},
		/**
		 * Called when the egg collides with the hero cake.
		 * Returns 'ignored' | 'cracked' | 'broken'.
		 */
		onCakeImpact(worldNormal, impactSpeed, depth, now, worldPos, worldQuat, worldScale, eggVel) {
			if (!this.isCollidable() || cooldown > 0) return 'ignored';
			if (impactSpeed < cfg.minImpactSpeed && depth < 0.09) return 'ignored';

			cooldown = cfg.hitCooldown;
			combo = now - lastHitT <= cfg.comboWindow ? combo + 1 : 1;
			lastHitT = now;

			const comboMult = 1 + (combo - 1) * cfg.comboStep;
			const rawEnergy = eggClamp((impactSpeed - cfg.minImpactSpeed) * 0.14 + depth * 1.15, 0.2, 0.72);
			const hitDamage = rawEnergy * cfg.crackStrength * comboMult;
			damage += hitDamage;
			tremor = 1.0;

			// Map world impact point (-worldNormal points from egg center toward cake contact) into egg UV
			invQuat.copy(worldQuat).invert();
			localDir.copy(worldNormal).negate().applyQuaternion(invQuat).normalize();
			let theta = Math.atan2(localDir.z, localDir.x);
			if (theta < 0) theta += Math.PI * 2;
			const u = theta / (Math.PI * 2);
			const phi = Math.atan2(Math.hypot(localDir.x, localDir.z) / rx, localDir.y / ry);
			const vCanvas = phi / Math.PI;

			paintEggCrack(
				colorCtx,
				bumpCtx,
				W,
				H,
				u,
				vCanvas,
				eggClamp(hitDamage * 1.45, 0.25, 1.35),
				cfg.crackSize,
				combo,
				seed + damage * 53
			);
			colorTex.needsUpdate = true;
			bumpTex.needsUpdate = true;

			if (damage >= cfg.breakThreshold) {
				triggerBreak(worldPos, worldQuat, worldScale, eggVel, worldNormal);
				return 'broken';
			}

			state = 'cracked';
			// Micro-separate the jagged seam as damage approaches breaking point
			const gap = Math.max(0, damage - 0.58) * 0.042 * size;
			intactTop.position.y = gap;
			intactBot.position.y = -gap;
			spawnCrackFlecks(worldPos, worldNormal, worldScale);
			return 'cracked';
		},
		/** Advances crack tremor, shell flecks, Baker's Magic yolk arc, and respawn. Returns orbit scale multiplier. */
		update(dt, t, cakeTarget, onAbsorb) {
			if (cooldown > 0) cooldown = Math.max(0, cooldown - dt);

			// Brief rattle on freshly cracked shell
			if (tremor > 0 && this.isCollidable()) {
				tremor = Math.max(0, tremor - dt * 6.5);
				const j = Math.sin(t * 72) * 0.035 * tremor;
				intactTop.rotation.z = j;
				intactBot.rotation.z = -j;
			}

			// Update non-fatal crack fleck puffs
			if (fleckActive) {
				let anyAlive = false;
				for (const fl of flecks) {
					if (fl.age >= fl.maxAge) continue;
					fl.age += dt;
					if (fl.age >= fl.maxAge) {
						fl.mesh.visible = false;
						continue;
					}
					anyAlive = true;
					fl.vel.y -= 7.8 * dt;
					fl.mesh.position.addScaledVector(fl.vel, dt);
					fl.mesh.rotation.x += fl.spin.x * dt;
					fl.mesh.rotation.y += fl.spin.y * dt;
					fl.mesh.rotation.z += fl.spin.z * dt;
					const k = 1 - fl.age / fl.maxAge;
					fl.mesh.scale.setScalar(Math.max(0.001, k * 0.65 * baseScale));
				}
				fleckActive = anyAlive;
				if (!anyAlive && state !== 'broken') fxGroup.visible = false;
			}

			if (state === 'broken') {
				breakAge += dt;

				// 1. Tumbling cracked shell halves drop under gravity and scale away cleanly
				const halfFade = 1 - eggSmooth(0.95, 1.55, breakAge);
				if (halfFade > 0.001) {
					topVel.y -= 7.4 * dt;
					botVel.y -= 7.4 * dt;
					fxTop.position.addScaledVector(topVel, dt);
					fxBot.position.addScaledVector(botVel, dt);
					fxTop.rotation.x += topSpin.x * dt;
					fxTop.rotation.y += topSpin.y * dt;
					fxTop.rotation.z += topSpin.z * dt;
					fxBot.rotation.x += botSpin.x * dt;
					fxBot.rotation.y += botSpin.y * dt;
					fxBot.rotation.z += botSpin.z * dt;
					const hs = Math.max(0.001, baseScale * halfFade);
					fxTop.scale.setScalar(hs);
					fxBot.scale.setScalar(hs);
				} else {
					fxTop.visible = false;
					fxBot.visible = false;
				}

				// 2. Shell shards scatter & shrink out
				const shardFade = 1 - eggSmooth(0.65, 1.32, breakAge);
				for (const sh of shards) {
					if (shardFade > 0.001) {
						sh.vel.y -= 8.4 * dt;
						sh.mesh.position.addScaledVector(sh.vel, dt);
						sh.mesh.rotation.x += sh.spin.x * dt;
						sh.mesh.rotation.y += sh.spin.y * dt;
						sh.mesh.rotation.z += sh.spin.z * dt;
						sh.mesh.scale.setScalar(Math.max(0.001, baseScale * 0.85 * shardFade));
					} else {
						sh.mesh.visible = false;
					}
				}

				// 3. Baker's Magic: Golden yolk + silky egg-white emerge, then arc cleanly into the cake
				const emergeU = eggSmooth(0.0, 0.34, breakAge);
				const arcU = eggSmooth(0.32, 1.24, breakAge);

				if (!absorbed) {
					// Elevated curved control point creates a playful whisking arc into the cake crown
					ctrlPt.copy(emergePos).lerp(cakeTarget, 0.45);
					ctrlPt.y += 1.05 * baseScale;
					ctrlPt.z += 0.55;

					if (breakAge < 0.32) {
						arcPos.copy(breakOrigin).lerp(emergePos, emergeU);
					} else {
						const inv = 1 - arcU;
						arcPos.set(
							inv * inv * emergePos.x + 2 * inv * arcU * ctrlPt.x + arcU * arcU * cakeTarget.x,
							inv * inv * emergePos.y + 2 * inv * arcU * ctrlPt.y + arcU * arcU * cakeTarget.y,
							inv * inv * emergePos.z + 2 * inv * arcU * ctrlPt.z + arcU * arcU * cakeTarget.z
						);
					}

					const stretch = 1 + Math.sin(arcU * Math.PI) * 0.28;
					const shrinkEnd = 1 - eggSmooth(0.84, 1.0, arcU);
					const ys = Math.max(0.001, baseScale * (0.25 + 0.85 * emergeU) * shrinkEnd);
					yolk.visible = true;
					yolk.position.copy(arcPos);
					yolk.scale.set(ys / Math.sqrt(stretch), ys * stretch, ys / Math.sqrt(stretch));
					yolk.rotation.set(t * 2.4, t * 3.1, 0);

					// Silky egg-white ribbon trails just behind the yolk
					const lagU = Math.max(0, arcU - 0.08);
					const invL = 1 - lagU;
					whiteRibbon.visible = true;
					if (breakAge < 0.32) {
						whiteRibbon.position.copy(arcPos);
					} else {
						whiteRibbon.position.set(
							invL * invL * emergePos.x + 2 * invL * lagU * ctrlPt.x + lagU * lagU * cakeTarget.x,
							invL * invL * emergePos.y + 2 * invL * lagU * ctrlPt.y + lagU * lagU * cakeTarget.y,
							invL * invL * emergePos.z + 2 * invL * lagU * ctrlPt.z + lagU * lagU * cakeTarget.z
						);
					}
					const ws = Math.max(0.001, ys * (0.95 + Math.sin(t * 9) * 0.08));
					whiteRibbon.scale.set(ws * 1.15, ws * 0.72, ws * 1.35);
					whiteRibbon.rotation.set(t * 1.6, t * 2.5, t * 1.9);

					// Golden shimmer trail following the yolk toward the cake
					for (let i = 0; i < motes.length; i++) {
						const mt = motes[i];
						const uTrail = arcU - mt.trailBias * 0.28;
						if (uTrail > 0.01 && uTrail < 0.98) {
							const it = 1 - uTrail;
							mt.mesh.visible = true;
							mt.mesh.position.set(
								it * it * emergePos.x + 2 * it * uTrail * ctrlPt.x + uTrail * uTrail * cakeTarget.x + Math.sin(t * 7 + mt.phase) * 0.14,
								it * it * emergePos.y + 2 * it * uTrail * ctrlPt.y + uTrail * uTrail * cakeTarget.y + Math.cos(t * 6 + mt.phase) * 0.14,
								it * it * emergePos.z + 2 * it * uTrail * ctrlPt.z + uTrail * uTrail * cakeTarget.z
							);
							const tw = Math.sin(((arcU - uTrail) / 0.28) * Math.PI);
							mt.mesh.scale.setScalar(Math.max(0.001, baseScale * (0.55 + 0.65 * tw)));
							mt.mesh.rotation.set(t * 3, t * 4, mt.phase);
							mt.mat.opacity = 0.85 * tw;
						} else {
							mt.mesh.visible = false;
						}
					}

					if (breakAge >= 1.24) {
						absorbed = true;
						yolk.visible = false;
						whiteRibbon.visible = false;
						burstCenter.copy(cakeTarget);
						if (onAbsorb) onAbsorb(breakOrigin);
					}
				} else {
					// 4. Celebratory Baker's Magic gold shimmer burst around the cake!
					const burstU = eggClamp((breakAge - 1.24) / 0.95);
					if (burstU < 1) {
						const ease = 1 - (1 - burstU) ** 3;
						const fade = Math.sin(burstU * Math.PI);
						for (let i = 0; i < motes.length; i++) {
							const mt = motes[i];
							mt.mesh.visible = true;
							const rad = (0.35 + ease * 1.45 * mt.speed) * baseScale;
							tmpV.copy(mt.dir).multiplyScalar(rad);
							mt.mesh.position.copy(cakeTarget).add(tmpV);
							mt.mesh.position.y += ease * 0.35;
							mt.mesh.rotation.set(t * 4 + mt.phase, t * 5, mt.phase);
							mt.mesh.scale.setScalar(Math.max(0.001, baseScale * (1.25 - 0.55 * burstU) * fade));
							mt.mat.opacity = 0.95 * fade;
						}
					} else {
						motes.forEach((m) => (m.mesh.visible = false));
						if (!fxTop.visible && !fxBot.visible) fxGroup.visible = false;
					}
				}

				if (breakAge >= cfg.respawnDelay) {
					reset();
					state = 'respawning';
					respawnAge = 0;
					return 0.001;
				}
				return 0;
			}

			if (state === 'respawning') {
				respawnAge += dt;
				const u = eggClamp(respawnAge / 0.72);
				if (u >= 1) {
					state = 'intact';
					return 1;
				}
				// Springy pop back into orbit
				const s = 1.65;
				return Math.max(0.001, 1 + (s + 1) * (u - 1) ** 3 + s * (u - 1) ** 2);
			}

			return 1;
		},
		reset,
		dispose() {
			colorTex.dispose();
			bumpTex.dispose();
			shellMat.dispose();
			topGeos.outerGeo.dispose();
			topGeos.innerGeo.dispose();
			topGeos.rimGeo.dispose();
			botGeos.outerGeo.dispose();
			botGeos.innerGeo.dispose();
			botGeos.rimGeo.dispose();
			shardGeo.dispose();
			yolkGeo.dispose();
			whiteGeo.dispose();
			moteGeo.dispose();
			motes.forEach((m) => m.mat.dispose());
		},
	};

	root.userData.egg = controller;
	return root;
}

/* ---------------------------------------------------------------------------
   Hero Cake-Theme Patisserie Orbit Items (Donuts, Biscuits, Macarons, Berries)
   ------------------------------------------------------------------------ */

/** Fluffy glazed ring donut ('vanilla' or 'chocolate') with wavy icing drip & colorful sprinkles. */
export function glazedDonut(mats, { flavor = 'vanilla', R = 0.24, tube = 0.105, seed = 1 } = {}) {
	const g = new THREE.Group();
	const r = rng(seed);

	// Golden fried brioche donut torus with pale equatorial proof ring
	const doughGeo = smooth(new THREE.TorusGeometry(R, tube, 26, 48));
	doughGeo.rotateX(Math.PI / 2);
	eachVertex(doughGeo, (v) => {
		const n = noise3(v.x * 8 + seed, v.y * 8, v.z * 8);
		v.x *= 1 + n * 0.03;
		v.z *= 1 + n * 0.03;
		v.y *= 0.88 + n * 0.04;
	});
	planarUV(doughGeo, doughGeo.attributes.position.array, (R + tube) * 2.2);
	doughGeo.computeVertexNormals();
	const dough = mesh(doughGeo, mats.donutDough);
	dough.receiveShadow = true;
	g.add(dough);

	// Glossy icing cap hugging the upper hemisphere with organic scalloped glaze drips
	const glazeGeo = smooth(new THREE.TorusGeometry(R, tube * 1.06, 22, 48));
	glazeGeo.rotateX(Math.PI / 2);
	const pos = glazeGeo.attributes.position;
	const keepIdx = [];
	const aV = new THREE.Vector3();
	const bV = new THREE.Vector3();
	const cV = new THREE.Vector3();

	eachVertex(glazeGeo, (v) => {
		const ang = Math.atan2(v.z, v.x);
		const drip = Math.sin(ang * 7 + seed) * 0.018 + Math.cos(ang * 11 - seed) * 0.011;
		v.y = v.y * 0.88 + 0.012;
		if (v.y < 0.008 + drip) {
			v.y = 0.008 + drip;
		}
	});
	// Trim bottom faces below the glaze drip line so the golden dough base shows cleanly
	const idx = glazeGeo.index;
	for (let i = 0; i < idx.count; i += 3) {
		const ia = idx.getX(i);
		const ib = idx.getX(i + 1);
		const ic = idx.getX(i + 2);
		aV.fromBufferAttribute(pos, ia);
		bV.fromBufferAttribute(pos, ib);
		cV.fromBufferAttribute(pos, ic);
		const avgY = (aV.y + bV.y + cV.y) / 3;
		if (avgY > 0.015) keepIdx.push(ia, ib, ic);
	}
	glazeGeo.setIndex(keepIdx);
	glazeGeo.computeVertexNormals();

	const glazeMat = flavor === 'chocolate' ? mats.chocoGlaze : mats.vanillaGlaze;
	const glaze = mesh(glazeGeo, glazeMat);
	glaze.receiveShadow = true;
	g.add(glaze);

	// Glossy jimmies / sprinkles resting flush on the upper glaze arc
	const sprGeo = new THREE.CapsuleGeometry(0.0095, 0.036, 4, 6);
	const sprCount = 34;
	const sprIm = new THREE.InstancedMesh(sprGeo, mats.sprinkleMat, sprCount);
	const cols = (
		flavor === 'chocolate'
			? ['#FAF6E8', '#E8A328', '#F4AFC0', '#D38203']
			: ['#E85A71', '#F4AFC0', '#E8A328', '#3E1803', '#FAF6E8']
	).map(C);
	const m4 = new THREE.Matrix4();
	const q = new THREE.Quaternion();
	const up = new THREE.Vector3(0, 1, 0);
	const norm = new THREE.Vector3();
	const qSpin = new THREE.Quaternion();
	const qLay = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

	for (let i = 0; i < sprCount; i++) {
		const u = (i / sprCount) * Math.PI * 2 + (r() - 0.5) * 0.22;
		const vAng = (r() - 0.5) * 1.15; // upper crown of torus
		const rad = R + Math.sin(vAng) * tube * 1.07;
		const x = Math.cos(u) * rad;
		const z = Math.sin(u) * rad;
		const y = Math.cos(vAng) * tube * 0.94 + 0.016;

		norm.set(Math.cos(u) * Math.sin(vAng), Math.cos(vAng), Math.sin(u) * Math.sin(vAng)).normalize();
		q.setFromUnitVectors(up, norm);
		qSpin.setFromAxisAngle(up, r() * Math.PI * 2);
		q.multiply(qSpin).multiply(qLay);
		const s = 0.85 + r() * 0.35;
		m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s));
		sprIm.setMatrixAt(i, m4);
		sprIm.setColorAt(i, cols[Math.floor(r() * cols.length)]);
	}
	sprIm.instanceMatrix.needsUpdate = true;
	if (sprIm.instanceColor) sprIm.instanceColor.needsUpdate = true;
	sprIm.castShadow = true;
	g.add(sprIm);

	return g;
}

/** Artisanal biscuit: 'chocchip' (golden chunk cookie) or 'shortbread' (scalloped butter biscuit). */
export function bakeryBiscuit(mats, { style = 'chocchip', radius = 0.27, seed = 2 } = {}) {
	const g = new THREE.Group();
	const r = rng(seed);
	const height = style === 'shortbread' ? 0.068 : 0.088;

	const geo = smooth(new THREE.CylinderGeometry(radius, radius * 0.96, height, 48, 6));
	eachVertex(geo, (v) => {
		const a = Math.atan2(v.z, v.x);
		const d = Math.hypot(v.x, v.z) / radius;
		if (style === 'shortbread') {
			// Classic bakery scalloped edge + gentle pillow top
			const scallop = 1 + 0.048 * Math.cos(a * 16) * smoothstep(0.55, 1.0, d);
			v.x *= scallop;
			v.z *= scallop;
			if (v.y > 0) v.y += (1 - d * d) * 0.014;
		} else {
			// Organic bakery cookie spread + cracked domed center
			const organic = 1 + 0.05 * noise3(Math.cos(a) * 2 + seed, Math.sin(a) * 2, seed);
			v.x *= organic;
			v.z *= organic;
			const dome = (1 - Math.min(1, d * d)) * 0.048;
			const crackle = 0.011 * fbm(v.x * 16 + seed, v.z * 16, seed, 3);
			if (v.y > 0) v.y += dome + crackle;
		}
	});
	paintVertices(geo, (v, c) => {
		const d = Math.min(1, Math.hypot(v.x, v.z) / radius);
		const n = noise3(v.x * 14 + seed, v.y * 14, v.z * 14) * 0.5 + 0.5;
		if (style === 'shortbread') {
			c.set('#F3DCA8').lerp(new THREE.Color('#D9A557'), smoothstep(0.65, 1.0, d) * 0.72 + n * 0.14);
		} else {
			c.set('#DAA054').lerp(new THREE.Color('#9E5A1E'), smoothstep(0.55, 1.0, d) * 0.78 + n * 0.2);
		}
	});
	geo.computeVertexNormals();
	const body = mesh(geo, mats.matte);
	body.receiveShadow = true;
	g.add(body);

	if (style === 'chocchip') {
		// Embedded dark chocolate chunks on top face
		const chipGeo = smooth(new THREE.IcosahedronGeometry(0.032, 1));
		chipGeo.scale(1.1, 0.58, 0.95);
		const chipCount = 11;
		const chips = new THREE.InstancedMesh(chipGeo, mats.chocoChip, chipCount);
		const m4 = new THREE.Matrix4();
		const q = new THREE.Quaternion();
		for (let i = 0; i < chipCount; i++) {
			const ang = (i / chipCount) * Math.PI * 2 + (r() - 0.5) * 0.5;
			const dist = (i === 0 ? 0.12 : 0.25 + r() * 0.56) * radius;
			const x = Math.cos(ang) * dist;
			const z = Math.sin(ang) * dist;
			const dNorm = dist / radius;
			const y = height * 0.5 + (1 - dNorm * dNorm) * 0.044;
			q.setFromEuler(new THREE.Euler(r() * 0.4, r() * Math.PI * 2, r() * 0.4));
			const s = 0.75 + r() * 0.55;
			m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s));
			chips.setMatrixAt(i, m4);
		}
		chips.instanceMatrix.needsUpdate = true;
		chips.castShadow = true;
		g.add(chips);
	} else {
		// Classic golden caramel glaze center medallion & docking dots on shortbread
		const dotGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.01, 10);
		const dotPositions = [
			[0, 0],
			[0.10, 0], [-0.10, 0], [0, 0.10], [0, -0.10],
			[0.072, 0.072], [-0.072, 0.072], [0.072, -0.072], [-0.072, -0.072],
		];
		const dots = new THREE.InstancedMesh(dotGeo, mats.patty, dotPositions.length);
		const m4 = new THREE.Matrix4();
		dotPositions.forEach(([dx, dz], idx) => {
			const dNorm = Math.hypot(dx, dz) / radius;
			const y = height * 0.5 + (1 - dNorm * dNorm) * 0.012;
			m4.makeTranslation(dx, y, dz);
			dots.setMatrixAt(idx, m4);
		});
		dots.instanceMatrix.needsUpdate = true;
		g.add(dots);
	}

	return g;
}

/** French patisserie macaron ('rose' or 'amber') with ruffled feet & creamy buttercream filling. */
export function macaron(mats, { tone = 'rose', radius = 0.22, seed = 3 } = {}) {
	const g = new THREE.Group();
	const shellColor = tone === 'rose' ? '#F39BB3' : '#E8A328';
	const shellShadow = tone === 'rose' ? '#DF7391' : '#C4730A';
	const fillingMat = tone === 'rose' ? mats.vanillaGlaze : mats.chocoGlaze;

	const makeShell = (isTop) => {
		const sg = new THREE.Group();
		const domeGeo = smooth(new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.5));
		eachVertex(domeGeo, (v) => {
			v.x *= radius;
			v.z *= radius;
			v.y = Math.pow(Math.max(0, v.y), 0.72) * (radius * 0.38);
		});
		paintVertices(domeGeo, (v, c) => {
			const d = Math.min(1, Math.hypot(v.x, v.z) / radius);
			c.set(shellColor).lerp(new THREE.Color(shellShadow), smoothstep(0.65, 1.0, d) * 0.45);
		});
		domeGeo.computeVertexNormals();
		const dome = mesh(domeGeo, mats.glossy);
		dome.position.y = 0.022;
		sg.add(dome);

		// Ruffled macaron "pied" (textured collar ring)
		const footGeo = smooth(new THREE.TorusGeometry(radius * 0.94, 0.021, 10, 40));
		footGeo.rotateX(Math.PI / 2);
		eachVertex(footGeo, (v) => {
			const a = Math.atan2(v.z, v.x);
			const ruffle = 1 + 0.08 * Math.sin(a * 22 + seed) + 0.05 * noise3(v.x * 28, seed, v.z * 28);
			v.x *= ruffle;
			v.z *= ruffle;
		});
		paintVertices(footGeo, (_v, c) => c.set(shellShadow));
		footGeo.computeVertexNormals();
		const foot = mesh(footGeo, mats.matte);
		foot.position.y = 0.015;
		sg.add(foot);

		if (!isTop) sg.rotation.x = Math.PI;
		sg.position.y = isTop ? 0.034 : -0.034;
		return sg;
	};

	// Creamy filling disc sandwiched between the two shells
	const creamGeo = smooth(new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, 0.072, 36, 3));
	eachVertex(creamGeo, (v) => {
		const ny = Math.abs(v.y) / 0.036;
		const bulge = 1 + (1 - ny * ny) * 0.09;
		v.x *= bulge;
		v.z *= bulge;
	});
	creamGeo.computeVertexNormals();
	const cream = mesh(creamGeo, fillingMat);

	g.add(makeShell(true), makeShell(false), cream);
	return g;
}

/** Glossy ripe strawberry with golden recessed achenes & sculpted green calyx leaves. */
export function strawberry(mats, { size = 1.0, seed = 4 } = {}) {
	const g = new THREE.Group();
	const r = rng(seed);
	const rx = 0.175 * size;
	const ry = 0.215 * size;

	// Classic heart-tapered berry silhouette
	const berryGeo = smooth(new THREE.SphereGeometry(1, 36, 26));
	eachVertex(berryGeo, (v) => {
		const ny = v.y; // -1 tip .. +1 crown
		const taper = ny < 0 ? 1 - Math.abs(ny) ** 1.35 * 0.68 : 1 - ny * 0.18;
		const shoulder = ny > 0.1 && ny < 0.75 ? 1.08 : 1.0;
		const organic = 1 + 0.04 * noise3(v.x * 3 + seed, v.y * 3, v.z * 3);
		v.x *= rx * taper * shoulder * organic;
		v.z *= rx * taper * shoulder * organic;
		v.y *= ry;
	});
	berryGeo.computeVertexNormals();
	const berry = mesh(berryGeo, mats.strawberryMat);
	berry.receiveShadow = true;
	g.add(berry);

	// Tiny golden strawberry seeds arrayed in a phyllotaxis spiral
	const seedGeo = new THREE.SphereGeometry(0.0085 * size, 6, 5);
	seedGeo.scale(0.85, 1.45, 0.6);
	const seedCount = 54;
	const seedIm = new THREE.InstancedMesh(seedGeo, mats.sesame, seedCount);
	const m4 = new THREE.Matrix4();
	const q = new THREE.Quaternion();
	const up = new THREE.Vector3(0, 1, 0);
	const norm = new THREE.Vector3();
	for (let i = 0; i < seedCount; i++) {
		const frac = (i + 1) / (seedCount + 2);
		const ny = 0.72 - frac * 1.56;
		const phi = Math.acos(Math.max(-0.98, Math.min(0.98, ny)));
		const th = i * 2.39996;
		const taper = ny < 0 ? 1 - Math.abs(ny) ** 1.35 * 0.68 : 1 - ny * 0.18;
		const rad = Math.sin(phi) * rx * taper * (ny > 0.1 && ny < 0.75 ? 1.08 : 1.0) * 1.01;
		const x = Math.cos(th) * rad;
		const z = Math.sin(th) * rad;
		const y = ny * ry;
		norm.set(x, y * 0.5, z).normalize();
		q.setFromUnitVectors(up, norm);
		m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
		seedIm.setMatrixAt(i, m4);
	}
	seedIm.instanceMatrix.needsUpdate = true;
	g.add(seedIm);

	// Green leafy calyx star + short stem on top
	const leafGeo = new THREE.ConeGeometry(0.055 * size, 0.15 * size, 5);
	leafGeo.scale(1, 1, 0.25);
	leafGeo.translate(0, 0.07 * size, 0);
	leafGeo.rotateX(Math.PI * 0.48);
	const leafCount = 6;
	for (let i = 0; i < leafCount; i++) {
		const leaf = mesh(leafGeo, mats.parsley);
		leaf.position.y = ry * 0.92;
		leaf.rotation.y = (i / leafCount) * Math.PI * 2 + (r() - 0.5) * 0.2;
		leaf.rotation.z = 0.12;
		g.add(leaf);
	}
	const stem = mesh(new THREE.CylinderGeometry(0.014 * size, 0.018 * size, 0.08 * size, 8), mats.herb);
	stem.position.y = ry * 1.08;
	stem.rotation.z = 0.16;
	g.add(stem);

	return g;
}

/* ---------------------------------------------------------------------------
   Footer Rain Signature Treats (Samosa, Wings, Drumsticks, Croissant, Roll)
   ------------------------------------------------------------------------ */

/** Golden flaky Kenyan triangle samosa with pinched crimped rim & fried pastry blisters. */
export function samosa(mats, { size = 0.46, seed = 1 } = {}) {
	const geo = smooth(new THREE.SphereGeometry(1, 56, 36));
	const normals = [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6];
	const sharpness = 6.5;

	const triR = (th) => {
		const dots = normals.map((n) => Math.cos(th - n));
		const m = Math.max(...dots);
		const smax = m + Math.log(dots.reduce((acc, d) => acc + Math.exp((d - m) * sharpness), 0)) / sharpness;
		return (size * 0.58) / Math.max(0.25, smax);
	};

	eachVertex(geo, (v) => {
		const th = Math.atan2(v.z, v.x);
		const rho = Math.min(1, Math.hypot(v.x, v.z));
		const edgeR = triR(th);
		const r = rho * edgeR;

		// Puff into a plump stuffed pillow at center; pinch into a crisp crimped seam at rim
		const pillow = Math.pow(Math.max(0, 1 - rho * rho), 0.72);
		const rimCrimp = smoothstep(0.76, 1.0, rho) * Math.sin(th * 30 + seed) * 0.008;
		const blister = fbm(Math.cos(th) * rho * 4.5 + seed, v.y * 4, Math.sin(th) * rho * 4.5, 3) * 0.018;
		const thickness = 0.018 + pillow * (size * 0.32);

		v.set(
			Math.cos(th) * r,
			Math.sign(v.y || 1) * Math.abs(v.y) ** 0.78 * thickness + rimCrimp + blister * (0.4 + 0.6 * pillow),
			Math.sin(th) * r
		);
	});

	paintVertices(geo, (v, c) => {
		const th = Math.atan2(v.z, v.x);
		const rho = Math.min(1, Math.hypot(v.x, v.z) / Math.max(0.01, triR(th)));
		const blister = smoothstep(0.2, 0.75, noise3(v.x * 16 + seed, v.y * 16, v.z * 16));
		// Golden-amber pastry belly with toasted crispy-brown crimped corners & blisters
		c.set('#E6A43D')
			.lerp(new THREE.Color('#B56114'), smoothstep(0.62, 1.0, rho) * 0.82)
			.lerp(new THREE.Color('#F3C86A'), blister * 0.35)
			.lerp(new THREE.Color('#7C350A'), smoothstep(0.84, 1.0, rho) * 0.4);
	});
	planarUV(geo, geo.attributes.position.array, size * 1.4);
	geo.computeVertexNormals();
	const m = mesh(geo, mats.pastryGold);
	m.receiveShadow = true;
	return m;
}

/** Glossy glazed masala chicken wing (bent drumette + flat wingette + sesame & herb flecks). */
export function chickenWing(mats, { size = 1.0, seed = 2 } = {}) {
	const g = new THREE.Group();
	const r = rng(seed);

	// Natural bent L-wing centerline (drumette → elbow bend → tapered wingette)
	const pts = [
		new THREE.Vector3(-0.34 * size, 0.02 * size, 0.14 * size),
		new THREE.Vector3(-0.20 * size, 0.03 * size, 0.04 * size),
		new THREE.Vector3(-0.04 * size, 0.01 * size, -0.10 * size),
		new THREE.Vector3(0.14 * size, 0.0 * size, -0.05 * size),
		new THREE.Vector3(0.32 * size, -0.02 * size, 0.06 * size),
		new THREE.Vector3(0.42 * size, -0.03 * size, 0.12 * size),
	];
	const curve = new THREE.CatmullRomCurve3(pts);
	const TS = 52;
	const RS = 18;
	const geo = new THREE.TubeGeometry(curve, TS, 1, RS, false);
	const pos = geo.attributes.position;
	const v = new THREE.Vector3();
	const ctr = new THREE.Vector3();

	const profile = (t) => {
		let rad;
		let flatY = 1.0;
		if (t < 0.44) {
			// Plump drumette
			const u = t / 0.44;
			rad = lerp(0.085, 0.135, Math.sin(u * Math.PI) ** 0.65);
			flatY = 0.88;
		} else if (t < 0.58) {
			// Bent elbow joint
			const u = (t - 0.44) / 0.14;
			rad = lerp(0.105, 0.128, u) * (0.88 + 0.12 * Math.cos(u * Math.PI));
			flatY = 0.72;
		} else {
			// Wider flattened wingette tapering to crisp tip
			const u = (t - 0.58) / 0.42;
			rad = lerp(0.138, 0.045, u ** 1.15);
			flatY = 0.58;
		}
		// Smooth rounded end caps at t=0 and t=1
		if (t < 0.08) rad *= Math.sqrt(Math.max(0.01, 1 - (1 - t / 0.08) ** 2));
		if (t > 0.92) rad *= Math.sqrt(Math.max(0.01, 1 - ((t - 0.92) / 0.08) ** 2));
		return [rad * size, flatY];
	};

	for (let i = 0; i <= TS; i++) {
		const t = i / TS;
		curve.getPointAt(t, ctr);
		const [rad, flatY] = profile(t);
		for (let j = 0; j <= RS; j++) {
			const idx = i * (RS + 1) + j;
			v.fromBufferAttribute(pos, idx).sub(ctr);
			const n = 1 + 0.14 * fbm(v.x * 3 + seed, t * 7, v.z * 3, 3);
			v.x *= rad * n;
			v.y *= rad * flatY * n;
			v.z *= rad * n;
			v.add(ctr);
			pos.setXYZ(idx, v.x, v.y, v.z);
		}
	}
	geo.computeVertexNormals();

	paintVertices(geo, (p, c) => {
		const n = noise3(p.x * 11 + seed, p.y * 11, p.z * 11) * 0.5 + 0.5;
		const charSpot = smoothstep(0.55, 0.88, noise3(p.x * 16 + 3, p.y * 16, p.z * 16 + seed));
		// Caramelized honey-masala glaze with dark smoky grill spots
		c.set('#B8420E')
			.lerp(new THREE.Color('#E37C22'), smoothstep(-0.04, 0.12, p.y) * 0.55 + n * 0.25)
			.lerp(new THREE.Color('#4B1505'), charSpot * 0.65);
	});
	const wingMesh = mesh(geo, mats.wingGlaze);
	wingMesh.receiveShadow = true;
	g.add(wingMesh);

	// Toasted sesame seeds + chopped dhania flecks stuck to the sticky glaze
	const seedGeo = new THREE.SphereGeometry(0.013 * size, 6, 5);
	seedGeo.scale(1.5, 0.55, 0.9);
	const sesCount = 16;
	const sesIm = new THREE.InstancedMesh(seedGeo, mats.sesame, sesCount);
	const m4 = new THREE.Matrix4();
	const q = new THREE.Quaternion();
	for (let i = 0; i < sesCount; i++) {
		const t = 0.14 + r() * 0.74;
		curve.getPointAt(t, ctr);
		const [rad, flatY] = profile(t);
		const a = (r() - 0.5) * Math.PI * 1.1;
		const px = ctr.x + Math.cos(a) * rad * 0.45;
		const py = ctr.y + Math.cos(a * 0.6) * rad * flatY * 0.98;
		const pz = ctr.z + Math.sin(a) * rad * 0.72;
		q.setFromEuler(new THREE.Euler(r() * 0.6, r() * Math.PI * 2, r() * 0.6));
		const s = 0.8 + r() * 0.4;
		m4.compose(new THREE.Vector3(px, py, pz), q, new THREE.Vector3(s, s, s));
		sesIm.setMatrixAt(i, m4);
	}
	sesIm.instanceMatrix.needsUpdate = true;
	g.add(sesIm);

	return g;
}

/** Crispy spiced fried chicken drumstick with sculpted meaty bulb & clean bone knuckle tip. */
export function chickenDrumstick(mats, { size = 1.0, seed = 3 } = {}) {
	const g = new THREE.Group();
	const L = 0.76 * size;

	// 1. Plump crispy fried meat body (y = 0 .. 0.66*L before rotating onto X)
	const meatPts = [];
	const steps = 26;
	for (let i = 0; i <= steps; i++) {
		const u = i / steps; // 0 = fat rounded end, 1 = tapered ankle
		let rad;
		if (u < 0.14) {
			const k = u / 0.14;
			rad = 0.188 * Math.sqrt(Math.max(0, 1 - (1 - k) ** 2));
		} else {
			const k = (u - 0.14) / 0.86;
			rad = 0.188 * (1 - 0.64 * k ** 1.25) + 0.024 * Math.sin(k * Math.PI);
		}
		meatPts.push(new THREE.Vector2(Math.max(0.001, rad * size), (u * 0.66 - 0.42) * L));
	}
	meatPts.push(new THREE.Vector2(0.001, (0.66 - 0.42) * L));

	const meatGeo = smooth(new THREE.LatheGeometry(meatPts, 40));
	meatGeo.rotateZ(-Math.PI / 2); // Align along +X (bulb at -X, ankle toward +X)
	eachVertex(meatGeo, (v) => {
		const n1 = fbm(v.x * 7 + seed, v.y * 7, v.z * 7, 4);
		const crunch = noise3(v.x * 22 + seed, v.y * 22, v.z * 22) * 0.014 * size;
		const k = 1 + n1 * 0.12;
		v.y = v.y * k * 0.92 + crunch;
		v.z = v.z * k + crunch;
		v.x += n1 * 0.015 * size;
	});
	paintVertices(meatGeo, (v, c) => {
		const n = noise3(v.x * 14 + seed, v.y * 14, v.z * 14) * 0.5 + 0.5;
		const ridge = smoothstep(0.45, 0.85, noise3(v.x * 24 + 2, v.y * 24, v.z * 24 + seed));
		// Golden-mahogany crispy spiced batter with toasted paprika highlights
		c.set('#B45616')
			.lerp(new THREE.Color('#D9852E'), n * 0.65)
			.lerp(new THREE.Color('#6E290A'), ridge * 0.52);
	});
	planarUV(meatGeo, meatGeo.attributes.position.array, L * 1.1);
	meatGeo.computeVertexNormals();
	const meat = mesh(meatGeo, mats.crispyCrust);
	meat.receiveShadow = true;
	g.add(meat);

	// 2. Clean exposed white bone shaft + double knuckle bulb sticking out +X
	const boneShaft = new THREE.CylinderGeometry(0.036 * size, 0.044 * size, 0.30 * L, 16);
	boneShaft.rotateZ(-Math.PI / 2);
	boneShaft.translate(0.32 * L, 0, 0);

	const knob1 = new THREE.SphereGeometry(0.052 * size, 14, 10);
	knob1.scale(0.95, 1.0, 0.85);
	knob1.translate(0.46 * L, 0.022 * size, 0.016 * size);

	const knob2 = new THREE.SphereGeometry(0.048 * size, 14, 10);
	knob2.scale(0.95, 0.95, 0.85);
	knob2.translate(0.46 * L, -0.020 * size, -0.016 * size);

	const boneGeo = mergeGeometries([boneShaft, knob1, knob2]);
	boneGeo.computeVertexNormals();
	const boneMat = mats.aioli.clone();
	boneMat.color = C('#F3EAD8');
	boneMat.roughness = 0.64;
	boneMat.clearcoat = 0.14;
	const bone = mesh(boneGeo, boneMat);
	bone.receiveShadow = true;
	g.add(bone);

	return g;
}

/** Flaky crescent butter croissant with 5 sculpted overlapping laminated pastry pleats. */
export function croissant(mats, { size = 1.0, seed = 4 } = {}) {
	// Classic crescent sweep (~150° arc) in the XZ plane
	const arcR = 0.34 * size;
	const span = Math.PI * 0.86;
	const pts = [];
	for (let i = 0; i <= 10; i++) {
		const u = i / 10;
		const a = -span * 0.5 + u * span;
		pts.push(new THREE.Vector3(Math.sin(a) * arcR, Math.sin(u * Math.PI) * 0.045 * size, Math.cos(a) * arcR - arcR * 0.55));
	}
	const curve = new THREE.CatmullRomCurve3(pts);
	const TS = 76;
	const RS = 22;
	const geo = new THREE.TubeGeometry(curve, TS, 1, RS, false);
	const pos = geo.attributes.position;
	const v = new THREE.Vector3();
	const ctr = new THREE.Vector3();
	const pleatTrack = new Float32Array(pos.count);

	for (let i = 0; i <= TS; i++) {
		const t = i / TS;
		curve.getPointAt(t, ctr);
		const env = Math.sin(t * Math.PI) ** 0.78;
		// 5 distinct overlapping rolled pastry bands (widest at the center belly)
		const wave = 0.5 + 0.5 * Math.cos((t - 0.5) * Math.PI * 10);
		const crease = smoothstep(0.06, 0.35, wave);
		let rad = (0.028 + 0.142 * env) * (0.82 + 0.22 * crease) * size;
		if (t < 0.04) rad *= Math.sqrt(Math.max(0.02, t / 0.04));
		if (t > 0.96) rad *= Math.sqrt(Math.max(0.02, (1 - t) / 0.04));

		for (let j = 0; j <= RS; j++) {
			const idx = i * (RS + 1) + j;
			v.fromBufferAttribute(pos, idx).sub(ctr);
			const flake = 1 + 0.045 * noise3(v.x * 6 + seed, t * 14, v.z * 6);
			v.x *= rad * flake;
			v.y *= rad * 0.84 * flake;
			v.z *= rad * flake;
			v.add(ctr);
			pos.setXYZ(idx, v.x, v.y, v.z);
			pleatTrack[idx] = crease;
		}
	}
	geo.computeVertexNormals();

	paintVertices(geo, (p, c, idx) => {
		const crease = pleatTrack[idx];
		const tipFactor = smoothstep(0.24 * size, 0.37 * size, Math.abs(p.x));
		const topWash = smoothstep(-0.04 * size, 0.14 * size, p.y);
		// Warm pale butter-gold inside the flaky folds; glossy toasted amber on the raised ridges & horns
		c.set('#F4D484')
			.lerp(new THREE.Color('#D47D1A'), crease * (0.58 + 0.38 * topWash))
			.lerp(new THREE.Color('#9E4A0B'), tipFactor * 0.55);
	});
	const m = mesh(geo, mats.pastryGold);
	m.receiveShadow = true;
	return m;
}

/** Swirled spiced cinnamon roll with dark cinnamon-sugar spiral & glossy vanilla icing glaze. */
export function cinnamonRoll(mats, { radius = 0.29, height = 0.22, seed = 5 } = {}) {
	const g = new THREE.Group();
	const geo = smooth(new THREE.CylinderGeometry(radius, radius * 0.94, height, 56, 12));

	eachVertex(geo, (v) => {
		const ny = (v.y + height * 0.5) / height; // 0..1
		const a = Math.atan2(v.z, v.x);
		const d = Math.hypot(v.x, v.z) / radius;
		// Soft baked pillow bulge on sides + raised coiled spiral grooves on top face
		const bulge = Math.sin(ny * Math.PI) * 0.07;
		const spiral = Math.sin(d * Math.PI * 6.5 - a + seed) * 0.5 + 0.5;
		const topGroove = smoothstep(0.72, 1.0, ny) * (spiral * 0.026 + (1 - d * d) * 0.025);
		const organic = 1 + bulge + 0.022 * noise3(v.x * 5 + seed, v.y * 5, v.z * 5);
		v.x *= organic;
		v.z *= organic;
		v.y += topGroove;
	});

	paintVertices(geo, (v, c) => {
		const ny = (v.y + height * 0.5) / height;
		const a = Math.atan2(v.z, v.x);
		const d = Math.min(1, Math.hypot(v.x, v.z) / radius);
		const spiralRibbon = smoothstep(0.62, 0.92, 0.5 - 0.5 * Math.sin(d * Math.PI * 6.5 - a + seed));
		const isTop = smoothstep(0.68, 0.92, ny);
		// Golden brioche coil with rich dark espresso-cinnamon sugar spiral on top
		c.set('#E2A24E')
			.lerp(new THREE.Color('#B56A20'), smoothstep(0.65, 1.0, d) * 0.48)
			.lerp(new THREE.Color('#4A1C07'), spiralRibbon * isTop * 0.88);
	});
	planarUV(geo, geo.attributes.position.array, radius * 2.2);
	geo.computeVertexNormals();
	const bun = mesh(geo, mats.pastryGold);
	bun.receiveShadow = true;
	g.add(bun);

	// Glossy white vanilla-bean cream cheese icing drizzle across the warm spiral top
	const icing = drizzle(mats, mats.vanillaGlaze, {
		width: radius * 1.48,
		depth: radius * 1.38,
		turns: 4,
		height: (x, z) => height * 0.5 + 0.022 * Math.max(0, 1 - (x * x + z * z) / (radius * radius)),
		radius: 0.019,
		seed: seed + 9,
	});
	g.add(icing);

	return g;
}