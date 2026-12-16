/**
 * Full asset preload during the intro curtain: downloads and decodes all page images
 * before reveal so scrolling never stutters on lazy image decoding.
 * (3D WebGL fallback illustrations are skipped since they only display when WebGL is unavailable.)
 */
export function preloadAll(onProgress = () => {}) {
	const imgs = [...document.querySelectorAll('img')].filter(
		(i) => !i.closest('[data-intro]') && !i.classList.contains('gl-fallback')
	);
	// Preload raster illustrations embedded inside inline SVG <image> tags as well.
	document.querySelectorAll('svg image[href]').forEach((el) => {
		const im = new Image();
		im.src = el.getAttribute('href');
		imgs.push(im);
	});
	const total = imgs.length || 1;
	let done = 0;
	const tick = () => onProgress(++done / total);
	if (!imgs.length) {
		onProgress(1);
		return Promise.resolve();
	}
	return Promise.all(
		imgs.map((img) => {
			img.loading = 'eager';
			const loaded =
				img.complete && img.naturalWidth
					? Promise.resolve()
					: new Promise((r) => {
							img.addEventListener('load', r, { once: true });
							img.addEventListener('error', r, { once: true });
						});
			return loaded
				.then(() => (img.decode ? img.decode().catch(() => {}) : null))
				.then(tick);
		})
	);
}