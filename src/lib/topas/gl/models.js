/**
 * Hybrid .glb dish loader with local Draco support, scale/pivot normalization,
 * glTF extras physics metadata, JSON-safe anchor extraction, and raycast surface sampling.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

export const DISH_MODELS = {
	helloKittyCake: { url: '/models/hello-kitty-cake.glb', targetWidth: 2.15 },
	watermelonSlice: { url: '/models/watermelon-slice.glb', targetWidth: 0.58, centerY: true },
	// loadedFriesBox: { url: '/models/loaded-fries-box.glb', targetWidth: 2.45 },
	// Ready to re-enable or add future hero dishes:
	// ugaliBowl: { url: '/models/ugali-bowl.glb', targetWidth: 2.35 },
	// chapati: { url: '/models/chapati.glb', targetWidth: 2.25 },
	// burger: { url: '/models/burger.glb', targetWidth: 2.1 },
	// samosa: { url: '/models/samosa.glb', targetWidth: 1.85 },
};

let loader = null;
let dracoLoader = null;

function getLoader() {
	if (loader) return loader;
	loader = new GLTFLoader();
	dracoLoader = new DRACOLoader();
	dracoLoader.setDecoderPath('/draco/');
	loader.setDRACOLoader(dracoLoader);
	return loader;
}

/**
 * Calibrates PBR materials exported from Blender while keeping all packed textures intact.
 */
function tuneMaterial(meshName, mat) {
	if (!mat) return;
	const n = (meshName || '').toLowerCase();

	if ('aoMapIntensity' in mat) mat.aoMapIntensity = 0.85;
	if ('metalness' in mat && !mat.metalnessMap) mat.metalness = 0;

	for (const key of ['map', 'normalMap', 'roughnessMap', 'aoMap']) {
		if (mat[key] && typeof mat[key].anisotropy === 'number') {
			mat[key].anisotropy = Math.max(mat[key].anisotropy, 4);
		}
	}

	if (n.includes('watermelonflesh')) {
		mat.envMapIntensity = 1.25;
	} else if (n.includes('watermelonrind')) {
		mat.envMapIntensity = 0.95;
	} else if (n.includes('watermelonseed')) {
		mat.envMapIntensity = 1.35;
	} else if (n.includes('butterfly') || n.includes('butterflies')) {
		mat.envMapIntensity = 1.5;
		mat.side = THREE.DoubleSide;
	} else if (n.includes('pearl')) {
		mat.envMapIntensity = 1.45;
	} else if (n.includes('kitty')) {
		mat.envMapIntensity = 1.05;
		if (mat.color) mat.color.setHex(0xffffff);
	} else if (n.includes('rosette') || n.includes('bottomtier')) {
		mat.envMapIntensity = 0.85;
	} else if (n.includes('toptier')) {
		mat.envMapIntensity = 0.72;
	} else if (n.includes('board')) {
		mat.envMapIntensity = 0.9;
	} else if (n.includes('kraft') || n.includes('box')) {
		mat.envMapIntensity = 0.55;
		if (mat.color) mat.color.setHex(0xffffff);
	} else if (n.includes('liner') || n.includes('paper')) {
		mat.envMapIntensity = 0.45;
		mat.side = THREE.DoubleSide;
	} else if (n.includes('fries')) {
		mat.envMapIntensity = 0.78;
	} else if (n.includes('cheese')) {
		mat.envMapIntensity = 1.2;
		mat.side = THREE.DoubleSide;
	} else if (n.includes('redsauce') || n.includes('whitesauce')) {
		mat.envMapIntensity = 1.4;
	} else if (n.includes('meat') || n.includes('glazed') || n.includes('bites')) {
		mat.envMapIntensity = 1.3;
	} else if (n.includes('jalapeno') || n.includes('scallion') || n.includes('pico')) {
		mat.envMapIntensity = 1.05;
	} else {
		mat.envMapIntensity = 0.8;
	}
	mat.needsUpdate = true;
}

function normalizeModel(root, targetWidth = 2.25, centerY = false) {
	const wrapper = new THREE.Group();
	wrapper.add(root);
	wrapper.updateMatrixWorld(true);

	const box = new THREE.Box3().setFromObject(root);
	if (box.isEmpty()) {
		wrapper.userData.bounds = { width: targetWidth, height: 1, depth: targetWidth, topY: 1 };
		wrapper.userData.anchors = {};
		wrapper.userData.physics = { mass: 1.0, restitution: 0.25, friction: 0.65, colliderRadius: targetWidth * 0.5 };
		return wrapper;
	}

	const size = new THREE.Vector3();
	const center = new THREE.Vector3();
	box.getSize(size);
	box.getCenter(center);

	const maxXZ = Math.max(size.x, size.z) || 1;
	const scale = targetWidth / maxXZ;

	root.scale.multiplyScalar(scale);
	root.position.set(
		-center.x * scale,
		-(centerY ? center.y : box.min.y) * scale,
		-center.z * scale
	);

	let physics = {
		mass: 1.0,
		restitution: 0.25,
		friction: 0.65,
		colliderRadius: targetWidth * 0.5,
	};

	root.traverse((obj) => {
		if (obj.userData && typeof obj.userData.physics_mass === 'number') {
			physics = {
				mass: obj.userData.physics_mass,
				restitution: obj.userData.physics_restitution ?? 0.2,
				friction: obj.userData.physics_friction ?? 0.7,
				colliderRadius: (obj.userData.physics_collider_radius ?? 1.0) * scale,
			};
		}
		if (!obj.isMesh) return;
		obj.castShadow = true;
		obj.receiveShadow = true;
		const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
		mats.forEach((m) => tuneMaterial(obj.name, m));
	});

	wrapper.updateMatrixWorld(true);

	const anchors = {};
	const invWrapper = wrapper.matrixWorld.clone().invert();
	const tmpPos = new THREE.Vector3();
	root.traverse((obj) => {
		if (obj.name && obj.name.startsWith('Anchor_')) {
			obj.getWorldPosition(tmpPos).applyMatrix4(invWrapper);
			anchors[obj.name] = { x: tmpPos.x, y: tmpPos.y, z: tmpPos.z };
		}
	});

	const finalBox = new THREE.Box3().setFromObject(wrapper);
	wrapper.userData.bounds = {
		width: finalBox.max.x - finalBox.min.x,
		height: finalBox.max.y - finalBox.min.y,
		depth: finalBox.max.z - finalBox.min.z,
		topY: finalBox.max.y,
	};
	wrapper.userData.anchors = anchors;
	wrapper.userData.physics = physics;

	return wrapper;
}

export function createSurfaceHitSampler(group, meshKeywords = ['ugali', 'stew', 'sukuma'], fallbackY = 1.0) {
	group.updateMatrixWorld(true);
	const targets = [];
	group.traverse((obj) => {
		if (!obj.isMesh) return;
		const name = obj.name.toLowerCase();
		if (!meshKeywords.length || meshKeywords.some((k) => name.includes(k))) {
			targets.push(obj);
		}
	});

	const raycaster = new THREE.Raycaster();
	const origin = new THREE.Vector3();
	const down = new THREE.Vector3(0, -1, 0);
	const normalMatrix = new THREE.Matrix3();
	const defaultUp = new THREE.Vector3(0, 1, 0);

	return (x, z, offset = 0) => {
		if (!targets.length) {
			return { y: fallbackY + offset, normal: defaultUp.clone(), hit: false };
		}
		origin.set(x, 6.0, z);
		raycaster.set(origin, down);
		const hits = raycaster.intersectObjects(targets, false);
		if (hits.length > 0) {
			const first = hits[0];
			const normal = defaultUp.clone();
			if (first.face) {
				normalMatrix.getNormalMatrix(first.object.matrixWorld);
				normal.copy(first.face.normal).applyMatrix3(normalMatrix).normalize();
				if (normal.y < 0) normal.negate();
			}
			return { y: first.point.y + offset, normal, hit: true };
		}
		return { y: fallbackY + offset, normal: defaultUp.clone(), hit: false };
	};
}

export function createSurfaceSampler(group, meshKeywords = ['ugali', 'stew', 'sukuma'], fallbackY = 1.0) {
	const hitSampler = createSurfaceHitSampler(group, meshKeywords, fallbackY);
	return (x, z, offset = 0) => hitSampler(x, z, offset).y;
}

export async function loadDishModels() {
	const gltfLoader = getLoader();
	const entries = Object.entries(DISH_MODELS);
	const loaded = {};

	await Promise.all(
		entries.map(async ([key, cfg]) => {
			try {
				const gltf = await gltfLoader.loadAsync(cfg.url);
				loaded[key] = normalizeModel(gltf.scene, cfg.targetWidth, Boolean(cfg.centerY));
			} catch (err) {
				console.warn(`[Hybrid 3D] Could not load ${cfg.url} (using procedural fallback):`, err);
				loaded[key] = null;
			}
		})
	);

	return loaded;
}

export function disposeModelLoader() {
	if (dracoLoader) {
		dracoLoader.dispose();
		dracoLoader = null;
	}
	loader = null;
}