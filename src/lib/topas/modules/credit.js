/**
 * Footer credits: hover reveals the secondary line (CSS).
 * Easter egg: repeated hovers cycle through playful kitchen notes from Ayesha.
 */
const LINES = {
	emedias: [
		null,
		'Loving the kitchen so far? Go on, give it a click.',
		null,
		'Fun fact: 47 fresh pastries were taste-tested while baking this site.',
		null,
		'Back again? You cannot eat the pixels, but you can order the real thing.',
		'Freshly spiced and handcrafted. Go ahead and click already!',
	],
	piqo: [
		null,
		'Every cake swirl and spice blend is handmade with love.',
		null,
		'Oven warm, buttercream whipped, and sauces drizzled to order.',
		null,
		'Craving something sweet or spiced? Our gallery is waiting.',
		'Pure pastry craft—click through and take a closer look.',
	],
};

export function initCredit() {
	document.querySelectorAll('[data-credit]').forEach((link) => {
		const bubble = link.querySelector('[data-credit-bubble]');
		const lines = LINES[link.dataset.credit] || [];
		if (!bubble || !lines.length) return;
		let count = 0;
		let timer = 0;
		link.addEventListener('pointerenter', () => {
			const line = lines[count % lines.length];
			count++;
			if (!line) return;
			bubble.textContent = line;
			bubble.classList.add('is-on');
			clearTimeout(timer);
			timer = setTimeout(() => bubble.classList.remove('is-on'), 3800);
		});
	});
}