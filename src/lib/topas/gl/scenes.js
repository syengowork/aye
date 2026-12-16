/**
 * Les quatre scènes 3D de la page. Chacune expose :
 *   { scene, camera, update(dt, t, w, h), pointer?(x, y, w, h, active), dispose?() }
 * Les valeurs de scroll arrivent par l'objet partagé `state` (écrit par GSAP).
 */
import * as THREE from 'three';
import * as F from '@/lib/topas/gl/food';
import * as D from '@/lib/topas/gl/dishes';
import { clamp, damp, lerp, range, rng, springStep } from '@/lib/topas/gl/noise';

const MAX_DT = 1 / 20;

const easeOutBack = (t, s = 1.7) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOutBounce = (x) => {
	const n1 = 7.5625;
	const d1 = 2.75;
	if (x < 1 / d1) return n1 * x * x;
	if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
	if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
	return n1 * (x -= 2.625 / d1) * x + 0.984375;
};

const safeDt = (dt) => (Number.isFinite(dt) ? clamp(dt, 0, MAX_DT) : 0);

function lights(
	scene,
	env,
	{
		key = '#FFE0B5',
		keyI = 2.6,
		rim = '#FFF6EA',
		rimI = 2.2,
		bounce = '#9C5B04',
		envI = 0.6,
		shadow = 0,
		mapSize = 1024,
		keyPos = [3.5, 6, 5],
	} = {}
) {
	scene.environment = env;
	scene.environmentIntensity = envI;

	const k = new THREE.DirectionalLight(key, keyI);
	k.position.set(...keyPos);
	k.userData.dir = keyPos;

	if (shadow) {
		k.castShadow = true;
		const c = k.shadow.camera;
		c.left = c.bottom = -shadow;
		c.right = c.top = shadow;
		c.near = 2;
		c.far = 20;
		c.updateProjectionMatrix();
		k.shadow.mapSize.set(mapSize, mapSize);
		k.shadow.bias = -0.0004;
		k.shadow.normalBias = 0.018;
		k.shadow.radius = 3;
		scene.add(k.target);
	}

	const r = new THREE.DirectionalLight(rim, rimI);
	r.position.set(-5, 3.5, -4);
	const f = new THREE.HemisphereLight('#FFF2E0', bounce, 0.55);
	const front = new THREE.DirectionalLight('#FFE9D2', 0.7);
	front.position.set(0, 1.5, 8);
	scene.add(k, r, f, front);
	return k;
}

function shadows(root, on = true) {
	root.traverse((o) => {
		if (!o.isMesh) return;
		const mats = Array.isArray(o.material) ? o.material : [o.material];
		const isFx = mats.some((m) => !m || m.isMeshBasicMaterial || (m.transparent && m.depthWrite === false));
		o.castShadow = on && !isFx;
		o.receiveShadow = on && !isFx;
	});
}

function aim(k, x, y, z) {
	k.target.position.set(x, y, z);
	k.target.updateMatrixWorld();
	const [dx, dy, dz] = k.userData.dir;
	k.position.set(x + dx, y + dy, z + dz);
}

function frame(camera, w, h, shift = 0, lift = 0) {
	if (!w || !h) return;
	camera.aspect = w / h;
	if (shift || lift) {
		const fw = w * (1 + 2 * Math.abs(shift));
		const fh = h * (1 + 2 * Math.abs(lift));
		camera.setViewOffset(fw, fh, shift > 0 ? 0 : fw - w, lift > 0 ? fh - h : 0, w, h);
	} else {
		camera.clearViewOffset();
	}
	camera.updateProjectionMatrix();
}

/* ===========================================================================
   HERO — bol d'ugali hybride (.glb + garnitures, vapeur & drapeau) + physique 3D
   ======================================================================== */
export function hero(kit, state) {
	const { mats } = kit;
	const scene = new THREE.Scene();
	const key = lights(scene, kit.env, {
		keyI: 3,
		envI: 0.55,
		keyPos: [4.6, 6.2, 2.8],
		shadow: 2.8,
		mapSize: kit.mobile ? 768 : 1024,
	});
	const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);

	const spin = new THREE.Group();
	const p = D.helloKittyCakeHero(mats, { flag: true, seed: 33 });
	p.group.position.y = -0.98;
	spin.add(p.group);
	scene.add(spin);

	const shadow = F.contactShadow(mats, 3.2, 2.6);
	shadow.position.y = -1.45;
	scene.add(shadow);

	const r = rng(77);
	const box = new THREE.Box3();
	const sphere = new THREE.Sphere();
	const orbit = D.floatingIngredients(mats).map((m, i, all) => {
		const g = new THREE.Group();
		g.add(m);
		scene.add(g);
		const egg = m.userData?.egg || null;
		if (egg) scene.add(egg.fxGroup);
		box.setFromObject(m).getBoundingSphere(sphere);
		const a = (i / all.length) * Math.PI * 2 + r() * 0.3;
		const rot = new THREE.Vector3((r() - 0.5) * 1.6, (r() - 0.5) * 1.6, (r() - 0.5) * 1.6);
		const itemRadius = Math.max(0.12, sphere.radius * 0.82);
		return {
			g,
			egg,
			a,
			rad: 2.75 + r() * 1.3,
			y: -1.3 + r() * 3,
			sp: (0.08 + r() * 0.1) * (r() < 0.5 ? -1 : 1),
			ph: r() * 6,
			rot,
			rot0: rot.clone(),
			s: 0.9 + r() * 0.5,
			r0: itemRadius,
			invMass: 1 / Math.max(0.12, itemRadius * 0.8),
			off: new THREE.Vector3(),
			vel: new THREE.Vector3(),
			pos: new THREE.Vector3(),
			cr: 0,
		};
	});
	shadows(scene);

	const tmp = new THREE.Vector3();
	const cakeTarget = new THREE.Vector3();
	const eggWorldQuat = new THREE.Quaternion();
	let magicBoost = 0;
	const ray = new THREE.Raycaster();
	const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
	const mouse = new THREE.Vector3(99, 99, 0);
	const prevMouse = new THREE.Vector3(99, 99, 0);
	const mouseVel = new THREE.Vector3();
	const ndc = new THREE.Vector2();

	const phys = p.physics ?? {};
	const mass = clamp(phys.mass ?? 1.45, 0.6, 3.5);
	const invBowlMass = 1 / mass;
	const restitution = clamp(phys.restitution ?? 0.22, 0.05, 0.8);
	const baseColliderR = phys.colliderRadius ?? 1.15;
	const solidBounce = lerp(7.5, 11.5, restitution);

	// Ressorts 3D indépendants du bol (translation, bascule, rotation et squash-stretch léger).
	const bx = { x: 0, v: 0 };
	const by = { x: 0, v: 0 };
	const bz = { x: 0, v: 0 };
	const rx = { x: 0, v: 0 };
	const rz = { x: 0, v: 0 };
	const squash = { x: 0, v: 0 };
	let spinExtra = 0;
	let spinVel = 0;

	const camX = { x: 0, v: 0 };
	const camY = { x: 0, v: 0 };

	// Suivi direct du pointeur avec nettoyage propre dans dispose().
	const ptr = { mx: 0, my: 0, active: false, down: false, poke: false };
	const cleanups = [];
	if (typeof window !== 'undefined') {
		const updatePtr = (e) => {
			if (!window.innerWidth || !window.innerHeight) return;
			ptr.mx = (e.clientX / window.innerWidth) * 2 - 1;
			ptr.my = (e.clientY / window.innerHeight) * 2 - 1;
			ptr.active = true;
		};
		const onMove = (e) => updatePtr(e);
		const onDown = (e) => {
			updatePtr(e);
			ptr.down = true;
			ptr.poke = true;
		};
		const onUp = () => {
			ptr.down = false;
		};
		const onLeave = () => {
			ptr.down = false;
			prevMouse.set(99, 99, 0);
			mouseVel.set(0, 0, 0);
		};
		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('pointerdown', onDown, { passive: true });
		window.addEventListener('pointerup', onUp, { passive: true });
		window.addEventListener('blur', onLeave, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave, { passive: true });
		cleanups.push(() => {
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerdown', onDown);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('blur', onLeave);
			document.documentElement.removeEventListener('pointerleave', onLeave);
		});
	}

	const solids = [
		{ c: new THREE.Vector3(), r: 0 }, // Corps du bol
		{ c: new THREE.Vector3(), r: 0 }, // Drapeau en rotation
	];

	const push = (o, nx, ny, nz, depth, strength, vxAdd = 0, vyAdd = 0) => {
		o.off.x += nx * depth;
		o.off.y += ny * depth;
		o.off.z += nz * depth;
		o.vel.x += nx * depth * strength + vxAdd;
		o.vel.y += ny * depth * strength + vyAdd;
		o.vel.z += nz * depth * strength;
		if (o.vel.lengthSq() > 144) o.vel.setLength(12);

		o.rot.x += ny * depth * 4.5 - vyAdd * 0.35;
		o.rot.y += nx * depth * 3.5;
		o.rot.z += -nx * depth * 4.5 + vxAdd * 0.35;
		if (o.rot.lengthSq() > 64) o.rot.setLength(8);
	};

	return {
		scene,
		camera,
		dispose() {
			cleanups.forEach((fn) => fn());
			orbit.forEach((o) => o.egg?.dispose());
		},
		update(rawDt, t, w, h) {
			if (!w || !h) return;
			const dt = safeDt(rawDt);
			const s = state.hero;
			const asp = w / h;
			const portrait = asp < 0.85;

			const targetMx = ptr.active ? ptr.mx : Number.isFinite(s.mx) ? s.mx : 0;
			const targetMy = ptr.active ? ptr.my : Number.isFinite(s.my) ? s.my : 0;

			const camStiff = 26 / Math.sqrt(mass);
			springStep(camX, targetMx, camStiff, 7.2, dt, 8);
			springStep(camY, targetMy, camStiff, 7.2, dt, 8);

			const enter = easeOutBack(clamp(s.enter), 1.4);
			const exit = clamp(s.p, 0, 1.5);

			camera.position.set(camX.x * 0.65, 0.5 - camY.x * 0.32, portrait ? 13.5 : 10);
			camera.lookAt(0, portrait ? 0.86 : 0.25, 0);
			frame(camera, w, h, 0, 0);

			// Projection monde du pointeur sur z = 0.
			ndc.set(targetMx, -targetMy);
			ray.setFromCamera(ndc, camera);
			if (ptr.active && exit < 0.9 && ray.ray.intersectPlane(plane, mouse)) {
				if (prevMouse.x < 50 && dt > 0) {
					mouseVel.subVectors(mouse, prevMouse).divideScalar(Math.max(dt, 1 / 120));
					if (mouseVel.lengthSq() > 400) mouseVel.setLength(20);
				} else {
					mouseVel.set(0, 0, 0);
				}
				prevMouse.copy(mouse);
			} else {
				mouse.set(99, 99, 0);
				prevMouse.set(99, 99, 0);
				mouseVel.set(0, 0, 0);
			}

			const base = portrait ? 0.8 : 1.05;
			const ps = Math.max(0.001, base * enter * (1 + exit * 0.5));
			const bob = Math.sin(t * 1.25) * 0.09;
			const bowlRadius = baseColliderR * 1.15 * ps;

			// Interaction tactile directe curseur ↔ bol d'ugali (couple de rotation + poussée + clic).
			if (ptr.active && dt > 0 && exit < 0.7 && mouse.x < 50) {
				const centerX = bx.x;
				const centerY = bob + exit * 3.2 + by.x - 0.08 * ps;
				const relX = mouse.x - centerX;
				const relY = mouse.y - centerY;
				const dist = Math.hypot(relX, relY);
				const hitRange = bowlRadius + 0.95;

				if (dist < hitRange) {
					const proximity = (hitRange - dist) / hitRange;
					const speed = mouseVel.length();

					if (speed > 0.12) {
						const gain = proximity * invBowlMass * dt;
						// Impulsion linéaire dans le sens du balayage
						bx.v += mouseVel.x * 1.9 * gain;
						by.v += mouseVel.y * 1.45 * gain;
						// Couple de bascule (produit vectoriel bras de levier × vitesse)
						const leverY = clamp(relY / (bowlRadius || 1), -1, 1);
						const leverX = clamp(relX / (bowlRadius || 1), -1, 1);
						rx.v += -mouseVel.y * 0.65 * gain;
						rz.v += (-mouseVel.x * 0.75 + mouseVel.y * leverX * 0.4) * gain;
						// Balayer le bord du bol accélère sa rotation autour de Y
						spinVel += (mouseVel.x * (1.25 + 0.45 * Math.abs(leverY))) * gain;
					}

					// Clic / tap : rebond céramique, squash élastique et rotation.
					if (ptr.poke) {
						by.v += 4.5 * invBowlMass;
						bx.v += clamp(-relX * 1.2, -1.6, 1.6) * invBowlMass;
						rx.v += 2.3 * invBowlMass;
						rz.v += clamp(relX * 1.7, -2.4, 2.4) * invBowlMass;
						spinVel += (relX >= 0 ? 1 : -1) * 4.2 * invBowlMass;
						squash.v += 2.6;
					}
				}
			}
			ptr.poke = false;

			// Intégration ressort-amortisseur du bol (inertie pondérée par la masse).
			const linK = 28 * invBowlMass;
			const linDamp = 6.0 / Math.sqrt(mass);
			springStep(bx, 0, linK, linDamp, dt, 6.5);
			springStep(by, 0, linK, linDamp, dt, 6.5);
			springStep(bz, 0, linK, linDamp, dt, 4.0);
			bx.x = clamp(bx.x, -1.1, 1.1);
			by.x = clamp(by.x, -0.85, 1.15);
			bz.x = clamp(bz.x, -0.6, 0.6);

			const rotK = 24 * invBowlMass;
			const rotDamp = 5.4 / Math.sqrt(mass);
			springStep(rx, 0, rotK, rotDamp, dt, 5.5);
			springStep(rz, 0, rotK, rotDamp, dt, 5.5);
			rx.x = clamp(rx.x, -0.52, 0.52);
			rz.x = clamp(rz.x, -0.52, 0.52);

			springStep(squash, 0, 95, 11, dt, 6);
			squash.x = clamp(squash.x, -0.1, 0.14);

			spinVel *= Math.exp(-2.6 * dt);
			spinVel = clamp(spinVel, -9, 9);
			spinExtra += spinVel * dt;

			const sqY = 1 + squash.x;
			const sqXZ = 1 / Math.sqrt(Math.max(0.75, sqY));
			spin.scale.set(ps * sqXZ, ps * sqY, ps * sqXZ);
			spin.position.set(bx.x, bob + exit * 3.2 + by.x, bz.x);
			spin.rotation.y = t * 0.42 + camX.x * 0.75 + spinExtra + (1 - enter) * 4 + exit * 2.4;
			spin.rotation.x = 0.14 + camY.x * 0.22 + rx.x - exit * 0.4;
			spin.rotation.z = Math.sin(t * 0.7) * 0.045 - camX.v * 0.05 + rz.x;

			// Drapeau et vapeur couplés à la vitesse linéaire et angulaire du bol.
			magicBoost = damp(magicBoost, 0, 2.4, dt);
			const speedMag = Math.hypot(bx.v, by.v, bz.v);
			const energy = clamp(speedMag * 0.42 + Math.abs(spinVel) * 0.22 + magicBoost, 0, 1.8);
			if (p.wave) p.wave(t, 1 + energy, bx.v + spinVel * 0.35, bz.v);
			aim(key, spin.position.x, spin.position.y + 0.4, spin.position.z);

			// Ombre de contact synchronisée au bol.
			const vis = clamp(enter) * clamp(1 - exit);
			const alt = bob + by.x;
			shadow.position.x = spin.position.x;
			shadow.position.z = spin.position.z;
			shadow.material.opacity = vis * clamp(0.78 - alt * 0.65, 0.2, 0.9);
			shadow.scale.setScalar(base * clamp(1 + alt * 0.45, 0.75, 1.35));

			// Obstacles dynamiques : corps du bol + drapeau en rotation.
			const flagCos = Math.cos(spin.rotation.y);
			const flagSin = Math.sin(spin.rotation.y);
			solids[0].c.set(spin.position.x, spin.position.y + 0.05 * ps, spin.position.z);
			solids[0].r = bowlRadius;
			solids[1].c.set(
				spin.position.x + 0.35 * flagCos * ps,
				spin.position.y + 1.55 * ps,
				spin.position.z - 0.35 * flagSin * ps
			);
			solids[1].r = 0.58 * ps;

			const k = clamp(enter * 1.2 - 0.1);
			const scl = portrait ? 0.8 : 1;
			const velDamp = Math.exp(-dt * 3.2);
			const homeDecay = Math.exp(-dt * 0.9);
			const rotRelax = 1 - Math.exp(-dt * 0.65);

			for (const o of orbit) {
				const a = o.a + t * o.sp;
				const rad = o.rad * (portrait ? 0.62 : 1) * (0.4 + 0.6 * k) * (1 + exit * 1.6);
				o.vel.multiplyScalar(velDamp);
				o.off.addScaledVector(o.vel, dt).multiplyScalar(homeDecay);
				o.pos
					.set(
						Math.cos(a) * rad,
						(o.y + Math.sin(t * 0.9 + o.ph) * 0.18) * (portrait ? 1.35 : 1) + exit * 2,
						Math.sin(a) * rad * 0.55 - 0.4
					)
					.add(o.off);
				o.cr = o.r0 * o.s * k * scl;
			}

			if (k > 0.2 && exit < 0.6) {
				for (let pass = 0; pass < 2; pass++) {
					for (let i = 0; i < orbit.length; i++) {
						const A = orbit[i];
						if (A.egg && !A.egg.isCollidable()) continue;
						for (let j = i + 1; j < orbit.length; j++) {
							const B = orbit[j];
							if (B.egg && !B.egg.isCollidable()) continue;
							tmp.subVectors(A.pos, B.pos);
							const d = tmp.length();
							const min = A.cr + B.cr;
							if (d < min && d > 1e-4) {
								tmp.divideScalar(d);
								const totalInv = A.invMass + B.invMass;
								const depth = min - d;
								const dA = depth * (A.invMass / totalInv);
								const dB = depth * (B.invMass / totalInv);
								push(A, tmp.x, tmp.y, tmp.z, dA, 7);
								push(B, -tmp.x, -tmp.y, -tmp.z, dB, 7);
								A.pos.addScaledVector(tmp, dA);
								B.pos.addScaledVector(tmp, -dB);
							}
						}
						for (let si = 0; si < solids.length; si++) {
							const so = solids[si];
							tmp.subVectors(A.pos, so.c);
							const d = tmp.length();
							const min = A.cr + so.r;
							if (d < min && d > 1e-4) {
								tmp.divideScalar(d);
								const depth = min - d;

								// Egg vs Cake collision: crack progressively & escalate on quick consecutive hits
								if (si === 0 && pass === 0 && A.egg) {
									const relSpeed =
										Math.hypot(A.vel.x - bx.v, A.vel.y - by.v, A.vel.z - bz.v) + depth * 12;
									A.g.updateMatrixWorld(true);
									A.g.getWorldQuaternion(eggWorldQuat);
									const eggScale = Math.max(0.001, A.s * k * scl);
									const outcome = A.egg.onCakeImpact(
										tmp,
										relSpeed,
										depth,
										t,
										A.pos,
										eggWorldQuat,
										eggScale,
										A.vel
									);

									if (outcome === 'cracked') {
										squash.v += 0.95;
									} else if (outcome === 'broken') {
										squash.v += 1.45;
										A.off.set(0, 0, 0);
										A.vel.set(0, 0, 0);
										break;
									}
								}

								push(A, tmp.x, tmp.y, tmp.z, depth, solidBounce);
								A.pos.addScaledVector(tmp, depth);
								// Transfert d'impulsion réciproque pondéré par le ratio de masse.
								if (si === 0 && pass === 0) {
									const share = invBowlMass / (invBowlMass + A.invMass);
									const impulse = depth * 1.4 * share;
									bx.v -= tmp.x * impulse;
									by.v -= tmp.y * impulse;
									bz.v -= tmp.z * impulse * 0.5;
									rz.v += tmp.x * impulse * 0.6;
								}
							}
						}
						if (pass === 0 && ptr.active && mouse.x < 50 && !(A.egg && !A.egg.isCollidable())) {
							tmp.subVectors(A.pos, mouse);
							tmp.z = 0;
							const d = tmp.length();
							const min = A.cr + 0.58;
							if (d < min && d > 1e-4) {
								tmp.divideScalar(d);
								const depth = (min - d) * 0.6;
								push(A, tmp.x, tmp.y, 0, depth, 12, mouseVel.x * 0.22, mouseVel.y * 0.22);
							}
						}
					}
				}
			}

			cakeTarget.set(spin.position.x, spin.position.y + 0.24 * ps, spin.position.z);

			for (const o of orbit) {
				let eggMult = 1;
				if (o.egg) {
					eggMult = o.egg.update(dt, t, cakeTarget, (origin) => {
						// Baker's Magic payoff: joyful cake bounce + sparkle boost when the golden yolk bakes in
						squash.v += 3.1;
						by.v += 1.35 * invBowlMass;
						spinVel += (origin.x >= spin.position.x ? -1 : 1) * 2.4 * invBowlMass;
						magicBoost = 1.15;
					});
					o.g.visible = eggMult > 0.001;
				}
				o.g.position.copy(o.pos);
				o.g.rotation.x += o.rot.x * dt;
				o.g.rotation.y += o.rot.y * dt;
				o.g.rotation.z += o.rot.z * dt;
				o.rot.lerp(o.rot0, rotRelax);
				o.g.scale.setScalar(Math.max(0.001, o.s * k * scl * eggMult));
			}
		},
	};
}

/* ===========================================================================
   BUILD — le plat s'assemble couche par couche, puis la cazuela se remplit
   ======================================================================== */
export function build(kit, state) {
	const { mats } = kit;
	const scene = new THREE.Scene();
	const key = lights(scene, kit.env, {
		key: '#FFE2B8',
		keyI: 3.2,
		rim: '#FFE6B8',
		rimI: 2.5,
		bounce: '#5C2A08',
		envI: 0.58,
		keyPos: [4.6, 6.2, 2.8],
		shadow: 2.8,
		mapSize: kit.mobile ? 768 : 1024,
	});
	const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);

	const FRIES_X = 6.4;

	// Left Stage (x = 0): Gourmet Burger on Slate Board
	const board = F.slateBoard(mats, 4.4, 1.7);
	board.position.y = -0.355;
	const boardShadow = F.contactShadow(mats, 5.6, 2.7);
	boardShadow.position.y = -0.405;
	scene.add(boardShadow, board);

	const turn = new THREE.Group();
	scene.add(turn);
	const burger = D.burgerBuild(mats, { flag: true, seed: 5 });
	turn.add(burger.group);
	const parts = burger.parts;
	const burgerLayers = [
		parts.bottomBun,
		parts.patty,
		parts.cheese,
		parts.lettuce,
		parts.tomatoes,
		parts.garnishes,
		parts.crown,
		parts.pick,
	];
	for (const o of burgerLayers) {
		o.userData.rest = o.position.clone();
		o.userData.restRot = o.rotation.clone();
	}

	const burst = F.sparks(mats, 10);
	burst.position.set(0.04, 1.55, 0.25);
	scene.add(burst);

	const bits = F.crumbs(mats, kit.mobile ? 22 : 34);
	bits.position.y = -0.31;
	scene.add(bits);

	// Right Stage (x = FRIES_X): Watertight Loaded Fries Kraft Boat Assembly
	const loaded = D.loadedFriesBuild(mats, { seed: 43, lite: kit.mobile });
	loaded.group.position.set(FRIES_X, -0.42, 0);
	loaded.group.scale.setScalar(1.16);
	const loadedShadow = F.contactShadow(mats, 3.8, 3.2);
	loadedShadow.position.set(FRIES_X, -0.43, 0);
	scene.add(loadedShadow, loaded.group);

	shadows(scene);

	const drop = (o, u, height = 4.2, spinScale = 1) => {
		o.visible = u > 0;
		if (!o.visible) return;
		const e = easeOutBounce(clamp(u));
		o.position.copy(o.userData.rest);
		o.position.y += (1 - e) * height;
		const k = 1 - easeOutCubic(clamp(u / 0.36));
		o.rotation.set(
			o.userData.restRot.x + k * 0.9 * spinScale,
			o.userData.restRot.y + k * 1.6 * spinScale,
			o.userData.restRot.z + k * 0.45 * spinScale
		);
	};

	const pipeSauce = (meshObj, u) => {
		const v = clamp(u);
		meshObj.visible = v > 0.001;
		if (!meshObj.visible) return;
		const total = meshObj.userData.indexCount || 0;
		const drawn = Math.floor(easeInOut(v) * total);
		meshObj.geometry.setDrawRange(0, drawn);
	};

	return {
		scene,
		camera,
		dispose() {},
		update(rawDt, t, w, h) {
			if (!w || !h) return;
			const P = clamp(state.build.p, 0, 1);
			const portrait = w / h < 0.85;

			// --- MODEL 1: BURGER LAYER-BY-LAYER BUILD (P = 0.02 → 0.74) ---
			// Step 01: Brioche heel + house sauce spread & crumb pop
			const bunT = range(P, 0.02, 0.13);
			drop(parts.bottomBun, bunT, 4.6, 0.65);

			const crumbT = clamp((bunT - 0.35) / 0.14);
			bits.visible = crumbT > 0;
			if (bits.visible) {
				const cs = easeOutBack(crumbT, 1.1);
				bits.scale.set(cs, clamp(crumbT * 1.4), cs);
			}

			// Step 02: Flame-seared spiced beef patty
			drop(parts.patty, range(P, 0.12, 0.23), 4.2, 0.75);

			// Step 03: Aged cheddar slice drops & melts over the patty rim
			drop(parts.cheese, range(P, 0.22, 0.31), 3.6, 0.5);
			const cheeseMelt = easeInOut(range(P, 0.28, 0.40));
			if (parts.cheese.morphTargetInfluences) {
				parts.cheese.morphTargetInfluences[0] = cheeseMelt;
			}

			// Step 04: Fresh crunch stack (lettuce → heirloom tomatoes → red onions & pickles)
			drop(parts.lettuce, range(P, 0.35, 0.44), 3.4, 0.85);
			drop(parts.tomatoes, range(P, 0.39, 0.48), 3.2, 0.7);
			drop(parts.garnishes, range(P, 0.43, 0.52), 3.0, 0.85);

			// Step 05: Sesame brioche crown + Ayesha flag skewer + spark burst
			drop(parts.crown, range(P, 0.49, 0.58), 4.4, 0.55);

			const pk = range(P, 0.55, 0.63);
			const wobbleT = range(P, 0.63, 0.69);
			parts.pick.visible = pk > 0;
			if (parts.pick.visible) {
				parts.pick.position.copy(parts.pick.userData.rest);
				parts.pick.position.y += (1 - easeOutCubic(pk) ** 2) * 4.6;
				parts.pick.rotation.z =
					parts.pick.userData.restRot.z + Math.sin(wobbleT * Math.PI * 3) * 0.06 * (1 - wobbleT);
			}
			if (burger.wave) burger.wave(t, 0.85);
			burst.userData.play(range(P, 0.615, 0.69), 0.75);

			// 360° Burger Showcase Spin
			const show = range(P, 0.62, 0.74);
			turn.rotation.y = easeInOut(show) * Math.PI * 2 + Math.sin(t * 0.6) * 0.06;

			// --- MODEL 2: LOADED FRIES ASSEMBLY + LIVE SAUCE DRIZZLE (P = 0.72 → 1.00) ---
			// Stage A: Golden crinkle-cut fries rain cleanly into the kraft boat
			const rainT = range(P, 0.73, 0.84);
			for (const fry of loaded.fries) {
				const k = clamp((rainT - fry.userData.delay * 0.65) / 0.35);
				fry.visible = k > 0;
				if (!fry.visible) continue;
				fry.position.copy(fry.userData.rest);
				fry.position.y += (1 - easeOutBounce(k)) * 3.8;
				fry.rotation.set(
					fry.userData.restRot.x + (1 - k) * fry.userData.spin.x,
					fry.userData.restRot.y + (1 - k) * fry.userData.spin.y,
					fry.userData.restRot.z + (1 - k) * fry.userData.spin.z
				);
			}

			// Stage B: Molten cheddar drapes over the fries mound
			const melt = range(P, 0.82, 0.90);
			loaded.cheese.visible = melt > 0;
			if (loaded.cheese.visible) {
				if (loaded.cheese.morphTargetInfluences) {
					loaded.cheese.morphTargetInfluences[0] = easeInOut(melt);
				}
				loaded.cheese.position.y =
					loaded.cheese.userData.baseY + (1 - easeOutCubic(range(P, 0.82, 0.86))) * 1.6;
			}

			// Stage C: Spiced glazed bites & jalapeño rings drop onto the cheese
			loaded.toppings.forEach((item, i) => {
				const st = 0.85 + (i / Math.max(1, loaded.toppings.length)) * 0.045;
				const k = range(P, st, Math.min(0.93, st + 0.035));
				item.visible = k > 0;
				if (!item.visible) return;
				item.position.copy(item.userData.rest);
				item.position.y += (1 - easeOutBounce(k)) * 2.4;
			});

			// Stage D: Signature creamy garlic aioli & spiced amber sauce pipe live across the top
			pipeSauce(loaded.sauces.white, range(P, 0.89, 0.955));
			pipeSauce(loaded.sauces.amber, range(P, 0.92, 0.985));

			// Stage E: Fresh dhania sprinkle + wooden forks drop in
			const herbT = range(P, 0.95, 0.99);
			loaded.herbs.visible = herbT > 0;
			if (loaded.herbs.visible) {
				loaded.herbs.scale.setScalar(Math.max(0.001, easeOutBack(herbT)));
			}

			loaded.forks.forEach((f, i) => {
				const k = range(P, 0.955 + i * 0.018, 1.0);
				f.visible = k > 0;
				if (f.visible) {
					f.position.y = f.userData.restY + (1 - easeOutBounce(k)) * 2.6;
				}
			});

			// Smooth camera glide from Burger (x = 0) → Loaded Fries (x = 6.4)
			const pan = easeInOut(range(P, 0.72, 0.82));
			const zoom = easeInOut(range(P, 0.58, 0.67)) * (1 - pan);
			const cx = lerp(0, FRIES_X, pan);
			const dist = (portrait ? 16.5 : 8.4) - zoom * (portrait ? 2.0 : 1.3) + pan * 0.2;
			camera.position.set(cx + Math.sin(t * 0.3) * 0.15, 2.55 - zoom * 0.5 + pan * 0.32, dist);
			camera.lookAt(cx, portrait ? 0.92 : 0.6, 0);
			frame(camera, w, h, portrait ? 0 : 0.11, 0);
			aim(key, cx, 0.45, 0);
		},
	};
}

/* ===========================================================================
   DRINKS — Cold-Pressed Mango-Passion Juice Bottle & Artisanal Coffee Tumbler
   ======================================================================== */
export function drinks(kit, state) {
	const { mats } = kit;
	const scene = new THREE.Scene();
	lights(scene, kit.env, {
		key: '#FFE4BA',
		keyI: 2.6,
		rim: '#FFF1D4',
		rimI: 3.1,
		bounce: '#5C2A08',
		envI: 0.65,
	});
	const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);

	const juice = F.juiceBottle(mats);
	const tumbler = F.coffeeTumbler(mats);
	const jg = new THREE.Group();
	const tg = new THREE.Group();
	jg.add(juice.group);
	tg.add(tumbler.group);
	juice.group.position.y = -0.9;
	tumbler.group.position.y = -0.9;
	scene.add(jg, tg);

	const burst = F.sparks(mats, 9);
	scene.add(burst);

	// 2-body clink recoil springs + live juice slosh & steam puff excitation
	const juiceRecoil = { x: 0, v: 0 };
	const tumblerRecoil = { x: 0, v: 0 };
	const sloshX = { x: 0, v: 0 };
	const sloshZ = { x: 0, v: 0 };
	let clinkExcite = 0;

	let clinkAt = -10;
	let wasTouching = false;
	let initialized = false;
	let prevA = 0;

	return {
		scene,
		camera,
		dispose() {},
		update(rawDt, t, w, h) {
			if (!w || !h) return;
			const dt = safeDt(rawDt);
			const P = clamp(state.drinks.p, 0, 1);
			const portrait = w / h < 0.85;
			const a = easeInOut(range(P, 0.05, 0.6));
			const touching = a > 0.995;

			if (!initialized) {
				wasTouching = touching;
				prevA = a;
				initialized = true;
			} else {
				const approachVel = dt > 0 ? clamp((a - prevA) / dt, -8, 8) : 0;
				sloshX.v -= approachVel * 0.48 * dt;

				if (touching && !wasTouching) {
					clinkAt = t;
					// Glass juice bottle is slightly heavier than the café cup tumbler
					juiceRecoil.v -= 1.45;
					tumblerRecoil.v += 2.15;
					sloshX.v -= 3.1;
					sloshZ.v += 0.95;
					clinkExcite = 1.5;
				}
			}
			wasTouching = touching;
			prevA = a;

			springStep(juiceRecoil, 0, 62, 7.2, dt, 6);
			springStep(tumblerRecoil, 0, 74, 6.4, dt, 8);
			springStep(sloshX, 0, 38, 3.2, dt, 8);
			springStep(sloshZ, 0, 34, 3.5, dt, 6);
			clinkExcite = damp(clinkExcite, 0, 2.2, dt);

			const since = Math.max(0, t - clinkAt);

			// Calibrated clink gap: bottle shoulder & tumbler rim kiss cleanly at (-0.06, 0.44)
			jg.position.set(lerp(-4.2, -0.51, a) + juiceRecoil.x, Math.sin(t * 1.1) * 0.05, 0);
			tg.position.set(lerp(4.2, 0.56, a) + tumblerRecoil.x, Math.sin(t * 1.1 + 1) * 0.05 + 0.02, 0.08);
			jg.rotation.z = lerp(0.22, -0.17, a) - juiceRecoil.x * 0.55 + Math.sin(t * 0.8) * 0.02;
			tg.rotation.z = lerp(-0.22, 0.18, a) - tumblerRecoil.x * 0.65 + Math.sin(t * 0.8 + 2) * 0.02;
			// Slight inward yaw keeps both "AYESHA" front labels cleanly legible toward camera
			jg.rotation.y = 0.24 + Math.sin(t * 0.45) * 0.09;
			tg.rotation.y = -0.22 + Math.sin(t * 0.45 + 1.2) * 0.08;

			juice.update(t, clinkExcite);
			juice.settle(sloshX.x, sloshZ.x);
			tumbler.update(t, clinkExcite);

			burst.position.set(-0.04, 0.52, 0.42);
			burst.userData.play(clamp(since / 0.6), 0.85);

			camera.position.set(0, 0.62, portrait ? 10.2 : 8.2);
			camera.lookAt(0, 0.28, 0);
			frame(camera, w, h);
		},
	};
}

/* ===========================================================================
   RAIN — Ayesha Treat Shower (Samosas, Wings, Drumsticks, Burgers, Croissants...)
   ======================================================================== */
export function rain(kit, state) {
	const { mats } = kit;
	const scene = new THREE.Scene();
	lights(scene, kit.env, {
		key: '#FFE2B8',
		keyI: 3.1,
		rim: '#FFE8BE',
		rimI: 3.0,
		bounce: '#682E08',
		envI: 0.72,
		keyPos: [4.2, 6.4, 5.2],
	});
	const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
	camera.position.set(0, 0, 16);
	camera.lookAt(0, 0, 0);

	const mobile = typeof window !== 'undefined' && matchMedia('(max-width: 760px)').matches;
	const N = mobile ? 9 : 20;
	const split = mobile;
	scene.traverse((o) => o.isLight && o.layers.enableAll());

	const specs = D.ayeshaRainTreats(mats);
	const r = rng(17);
	const bodies = [];
	const scaleMult = mobile ? 0.86 : 0.96;
	const BASE_HALF_H = Math.tan(THREE.MathUtils.degToRad(15)) * 16;
	let halfH = BASE_HALF_H;
	let halfW = BASE_HALF_H;
	let spawnClock = 0;

	const ptr = { x: 99, y: 99, vx: 0, vy: 0, active: false, hasPrev: false, tapPop: false };

	// Shuffled treat order so samosas, wings, drumsticks, burgers & croissants rain in a rich mix
	const order = Array.from({ length: N }, (_, i) => i % specs.length);
	for (let i = order.length - 1; i > 0; i--) {
		const j = Math.floor(r() * (i + 1));
		[order[i], order[j]] = [order[j], order[i]];
	}

	const pool = Array.from({ length: N }, (_, i) => {
		const spec = specs[order[i]];
		const g = spec.group.clone(true);
		g.position.set(0, 0, 0);
		g.rotation.set(0, 0, 0);
		g.scale.setScalar(scaleMult);
		const inner = new THREE.Group();
		inner.add(g);
		if (split && i % 2) inner.traverse((o) => o.layers.set(1));
		inner.visible = false;
		scene.add(inner);
		return {
			o: inner,
			rad: spec.rad * scaleMult,
			mass: spec.mass,
		};
	});

	// Park prototypes off-screen AFTER cloning so pool instances stay centered at (0, 0, 0)
	specs.forEach((sp, i) => {
		sp.group.position.set(i * 3, -200, 0);
		scene.add(sp.group);
	});
	let warming = false;

	function spawn() {
		const slot = pool[bodies.length];
		if (!slot) return;
		slot.o.rotation.set((r() - 0.5) * 0.9, r() * Math.PI * 2, (r() - 0.5) * 1.4);
		slot.o.visible = true;
		const mass = slot.mass * (0.9 + r() * 0.2);
		bodies.push({
			o: slot.o,
			rad: slot.rad,
			invMass: 1 / mass,
			p: new THREE.Vector3((r() - 0.5) * halfW * 1.55, halfH + 1.4 + r() * 2.2, (r() - 0.5) * 1.4),
			v: new THREE.Vector3((r() - 0.5) * 2.4, -2.2 - r() * 3.0, 0),
			w: new THREE.Vector3((r() - 0.5) * 1.6, (r() - 0.5) * 2.8, (r() - 0.5) * 5.8),
		});
	}

	function reset() {
		bodies.splice(0).forEach((b) => {
			b.o.visible = false;
		});
		spawnClock = 0;
		ptr.active = false;
		ptr.hasPrev = false;
		ptr.tapPop = false;
		ptr.vx = 0;
		ptr.vy = 0;
	}
	state.rain.reset = reset;

	return {
		scene,
		camera,
		split,
		dispose() {
			if (state.rain.reset === reset) state.rain.reset = null;
		},
		warm(on) {
			warming = on;
			pool.forEach((slot, i) => {
				slot.o.visible = on;
				slot.o.position.set(((i % 6) - 2.5) * 1.4, Math.floor(i / 6) * 1.4 - 1.5, 0);
			});
		},
		pointer(x, y, w, h, active) {
			if (!w || !h) return;
			if (!active) {
				ptr.active = false;
				ptr.hasPrev = false;
				ptr.tapPop = false;
				ptr.vx = 0;
				ptr.vy = 0;
				return;
			}
			halfH = BASE_HALF_H;
			halfW = halfH * (w / h);
			const wx = ((x / w) * 2 - 1) * halfW;
			const wy = -((y / h) * 2 - 1) * halfH;
			if (ptr.hasPrev) {
				ptr.vx = clamp(wx - ptr.x, -2.8, 2.8);
				ptr.vy = clamp(wy - ptr.y, -2.8, 2.8);
			} else {
				ptr.vx = 0;
				ptr.vy = 0;
				ptr.hasPrev = true;
				ptr.tapPop = true; // Fresh tap/click gives nearby treats a playful upward pop
			}
			ptr.x = wx;
			ptr.y = wy;
			ptr.active = true;
		},
		update(rawDt, t, w, h) {
			if (!w || !h) return;
			const dt = Math.min(safeDt(rawDt), 1 / 30);
			camera.aspect = w / h;
			camera.updateProjectionMatrix();
			if (warming || dt <= 0) return;

			halfH = BASE_HALF_H;
			halfW = halfH * camera.aspect;

			if (state.rain.active && bodies.length < N) {
				spawnClock -= dt;
				if (spawnClock <= 0) {
					spawn();
					spawnClock = mobile ? 0.14 : 0.1;
				}
			}

			const restFriction = Math.exp(-3.4 * dt);
			const spinDamp = Math.exp(-1.1 * dt);
			const lowSpinDamp = Math.exp(-7.5 * dt);
			const uprightRate = 1 - Math.exp(-4.2 * dt);
			const restTiltDamp = Math.exp(-10.5 * dt);
			const restYawDamp = Math.exp(-2.4 * dt);
			const floorLinDamp = Math.exp(-10 * dt);
			const floorAngDamp = Math.exp(-14 * dt);

			for (const b of bodies) {
				b.v.y -= 20 * dt;

				if (ptr.active) {
					const dx = b.p.x - ptr.x;
					const dy = b.p.y - ptr.y;
					const d = Math.hypot(dx, dy);
					const reach = b.rad + 1.15;
					if (d < reach) {
						const k = (reach - d) / reach;
						const invD = 1 / (d || 1);
						const im = b.invMass;
						b.v.x += (dx * invD * k * 42 * dt + ptr.vx * 4.2) * im;
						b.v.y += (dy * invD * k * 42 * dt + Math.abs(ptr.vy) * 4.2 + k * 25 * dt) * im;
						b.w.z += clamp(-ptr.vx * 5.8 * im, -5.8, 5.8);
						if (ptr.tapPop) {
							b.v.x += dx * invD * k * 3.8 * im;
							b.v.y += (4.6 + k * 4.2) * im;
							b.w.x += (r() - 0.5) * 4.5 * im;
							b.w.z += (dx >= 0 ? -1 : 1) * 4.2 * im;
						}
					}
				}

				b.p.addScaledVector(b.v, dt);

				const floor = -halfH + b.rad + 0.14;
				const wallX = Math.max(b.rad, halfW - b.rad * 0.65);

				if (b.p.y < floor) {
					b.p.y = floor;
					if (b.v.y < -0.75) {
						b.v.y *= -0.34;
					} else {
						b.v.y = 0;
					}
					b.w.z = damp(b.w.z, -b.v.x / b.rad, 6, dt);
					b.v.x *= floorLinDamp;
					b.w.x *= floorAngDamp;
					b.w.y *= floorAngDamp;
				}

				if (Math.abs(b.p.x) > wallX) {
					b.p.x = Math.sign(b.p.x) * wallX;
					b.v.x *= -0.46;
					b.w.z += clamp(b.v.y * 0.25 * Math.sign(b.p.x), -2.5, 2.5);
				}
				b.p.z = clamp(b.p.z, -1, 1);
			}
			ptr.tapPop = false;

			const ptrDecay = Math.exp(-18 * dt);
			ptr.vx *= ptrDecay;
			ptr.vy *= ptrDecay;

			// Multi-pass solver (3 iterations) with per-treat collider radii + Coulomb rolling friction
			const frictionMu = 0.28;

			for (let iter = 0; iter < 3; iter++) {
				for (let i = 0; i < bodies.length; i++) {
					const a = bodies[i];
					for (let j = i + 1; j < bodies.length; j++) {
						const c = bodies[j];
						const dx = c.p.x - a.p.x;
						const dy = c.p.y - a.p.y;
						const minDist = a.rad + c.rad;
						const dSq = dx * dx + dy * dy;
						if (dSq < minDist * minDist) {
							const d = Math.sqrt(dSq) || 0.001;
							const nx = dx / d;
							const ny = dy / d;
							const totalInv = a.invMass + c.invMass;
							const overlap = minDist - d;
							const pushA = overlap * (a.invMass / totalInv);
							const pushC = overlap * (c.invMass / totalInv);
							a.p.x -= nx * pushA;
							a.p.y -= ny * pushA;
							c.p.x += nx * pushC;
							c.p.y += ny * pushC;

							if (iter === 0) {
								const rvx = c.v.x - a.v.x;
								const rvy = c.v.y - a.v.y;
								const vn = rvx * nx + rvy * ny;
								if (vn < 0) {
									const e = vn < -1.1 ? 0.28 : 0.02;
									const jn = (-(1 + e) * vn) / totalInv;
									a.v.x -= jn * nx * a.invMass;
									a.v.y -= jn * ny * a.invMass;
									c.v.x += jn * nx * c.invMass;
									c.v.y += jn * ny * c.invMass;

									const tx = -ny;
									const ty = nx;
									const vt = rvx * tx + rvy * ty;
									const jt = clamp(-vt / totalInv, -jn * frictionMu, jn * frictionMu);
									a.v.x -= jt * tx * a.invMass;
									a.v.y -= jt * ty * a.invMass;
									c.v.x += jt * tx * c.invMass;
									c.v.y += jt * ty * c.invMass;

									const spinDelta = clamp((jt / Math.max(0.4, (a.rad + c.rad) * 0.5)) * 0.55, -2.4, 2.4);
									a.w.z -= spinDelta * a.invMass;
									c.w.z -= spinDelta * c.invMass;
								}
							}
						}
					}

					const floorA = -halfH + a.rad + 0.14;
					const wallA = Math.max(a.rad, halfW - a.rad * 0.65);
					if (a.p.y < floorA) a.p.y = floorA;
					if (Math.abs(a.p.x) > wallA) a.p.x = Math.sign(a.p.x) * wallA;
				}
			}

			for (const b of bodies) {
				const floor = -halfH + b.rad + 0.14;
				const speedSq = b.v.x * b.v.x + b.v.y * b.v.y;
				const low = b.p.y < floor + b.rad * 2.4 && Math.abs(b.v.y) < 1.2;
				if (low && speedSq < 0.004 && b.w.lengthSq() < 0.01) {
					b.v.x = 0;
					b.v.y = 0;
					b.w.set(0, 0, 0);
				}

				b.o.position.copy(b.p);
				b.o.rotation.x += b.w.x * dt;
				b.o.rotation.y += b.w.y * dt;
				b.o.rotation.z += b.w.z * dt;

				b.w.multiplyScalar(spinDamp);
				if (b.w.lengthSq() > 81) b.w.setLength(9);
				if (speedSq < 0.64) b.w.multiplyScalar(lowSpinDamp);

				if (low) {
					const tz = Math.round(b.o.rotation.z / (Math.PI * 2)) * Math.PI * 2;
					const tx = Math.round(b.o.rotation.x / (Math.PI * 2)) * Math.PI * 2;
					b.o.rotation.z += (tz - b.o.rotation.z) * uprightRate;
					b.o.rotation.x += (tx - b.o.rotation.x) * uprightRate;
					b.w.x *= restTiltDamp;
					b.w.z *= restTiltDamp;
					b.w.y *= restYawDamp;
					b.v.x *= restFriction;
				}
			}
		},
	};
}