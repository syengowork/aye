/**
 * Live opening status (Africa/Nairobi — EAT), optional launch countdown,
 * and active-day highlight inside the Opening Hours section.
 */
const DAYS_SHORT = ['', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const DAYS_LONG = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// Canonical Ayesha Kitchen hours (ISO weekdays: 1 = Mon ... 7 = Sun; Closed Mon)
const AYESHA_TZ = 'Africa/Nairobi';
const AYESHA_HOURS = {
	2: ['09:00', '20:00'],
	3: ['09:00', '20:00'],
	4: ['09:00', '20:00'],
	5: ['09:00', '20:00'],
	6: ['10:00', '21:00'],
	7: ['10:00', '21:00'],
};

const toMin = (s) => {
	const [hh, mm] = s.split(':').map(Number);
	return hh * 60 + mm;
};

/** Falls back to Ayesha Kitchen's Nairobi schedule when legacy defaults are passed. */
function resolveSchedule(data = {}) {
	const rawTz = data.tz;
	const tz = !rawTz || rawTz === 'Europe/Zurich' ? AYESHA_TZ : rawTz;

	const rawHours = data.hours;
	const isLegacyDefault =
		!rawHours ||
		(Object.keys(rawHours).length === 3 &&
			rawHours[3]?.[0] === '18:30' &&
			rawHours[5]?.[0] === '17:00');

	const hours = isLegacyDefault ? AYESHA_HOURS : rawHours;
	return { tz, hours };
}

/** ISO weekday (1 = Mon .. 7 = Sun) and minutes since midnight in target timezone. */
function localNow(tz) {
	const parts = new Intl.DateTimeFormat('en-GB', {
		timeZone: tz,
		weekday: 'short',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	}).formatToParts(new Date());
	const get = (t) => parts.find((p) => p.type === t)?.value;
	const day = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[get('weekday')] || 1;
	return { day, min: Number(get('hour')) * 60 + Number(get('minute')) };
}

function compute(data) {
	const { tz, hours } = resolveSchedule(data);
	const { day, min } = localNow(tz);
	const launch = data.launch ? Date.parse(data.launch) : 0;
	const before = launch && Date.now() < launch;

	if (before) {
		const parts = new Intl.DateTimeFormat('en-GB', {
			day: '2-digit',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23',
			timeZone: tz,
		}).formatToParts(new Date(launch));
		const get = (t) => parts.find((p) => p.type === t)?.value;
		const date = `${get('day')} ${get('month')}`;
		const time = `${get('hour')}:${get('minute')}`;
		const narrow = typeof window !== 'undefined' && window.innerWidth < 520;
		return {
			open: false,
			today: day,
			text: narrow ? `Opening ${date}` : `Opening ${date} at ${time}`,
			k: 'Coming Soon!',
			sub: `${date} at ${time}`,
		};
	}

	const today = hours[day];
	if (today) {
		const [openAt, closeAt] = today;
		if (min >= toMin(openAt) && min < toMin(closeAt)) {
			return {
				open: true,
				today: day,
				text: `Open now · Until ${closeAt}`,
				k: 'Open Now!',
				sub: `Fresh from the oven until ${closeAt}`,
			};
		}
		if (min < toMin(openAt)) {
			return {
				open: false,
				today: day,
				text: `Today from ${openAt}`,
				k: 'Opening Today!',
				sub: `Kitchen opens at ${openAt}`,
			};
		}
	}

	for (let i = 1; i <= 7; i++) {
		const nextDay = ((day - 1 + i) % 7) + 1;
		if (hours[nextDay]) {
			const openAt = hours[nextDay][0];
			const isTomorrow = i === 1;
			return {
				open: false,
				today: day,
				text: `${isTomorrow ? 'Tomorrow' : DAYS_SHORT[nextDay]} from ${openAt}`,
				k: 'See you soon!',
				sub: `${isTomorrow ? 'Tomorrow' : DAYS_LONG[nextDay]} from ${openAt}`,
			};
		}
	}

	return { open: false, today: day, text: 'Open Tue – Sun', k: 'Ayesha!', sub: 'Handmade with love' };
}

export function initStatus(data = {}) {
	const statusText = document.querySelector('[data-status-text]');
	const counters = [...document.querySelectorAll('[data-countdown]')];
	const launch = data.launch ? Date.parse(data.launch) : 0;
	const pad = (n) => String(Math.max(0, n)).padStart(2, '0');
	const setText = (el, v) => {
		if (el && el.textContent !== v) el.textContent = v;
	};

	const render = () => {
		const s = compute(data);
		setText(statusText, s.text);
		document.documentElement.classList.toggle('is-open', s.open);

		document.querySelectorAll('[data-hours-row]').forEach((row) => {
			// Normalize 0 -> 7 so both data-days="6,0" and data-days="6,7" highlight Sunday accurately.
			const days = (row.dataset.days || '')
				.split(',')
				.map((n) => {
					const num = Number(n.trim());
					return num === 0 ? 7 : num;
				});
			row.classList.toggle('is-today', days.includes(s.today));
		});

		const left = launch - Date.now();
		for (const cd of counters) {
			if (left > 0) {
				const sec = Math.floor(left / 1000);
				setText(cd.querySelector('[data-cd="d"]'), pad(Math.floor(sec / 86400)));
				setText(cd.querySelector('[data-cd="h"]'), pad(Math.floor((sec % 86400) / 3600)));
				setText(cd.querySelector('[data-cd="m"]'), pad(Math.floor((sec % 3600) / 60)));
				setText(cd.querySelector('[data-cd="s"]'), pad(sec % 60));
				continue;
			}
			if (!cd.classList.contains('is-live')) {
				cd.classList.add('is-live');
				const label = cd.querySelector('[data-cd-label]');
				if (label) label.textContent = cd.dataset.summary || '';
				const open = cd.querySelector('.countdown__open');
				if (open) open.hidden = false;
			}
			setText(cd.querySelector('[data-open-k]'), s.k || 'Ayesha!');
			setText(cd.querySelector('[data-open-text]'), s.sub || cd.dataset.summary || '');
		}
	};

	render();
	const timer = setInterval(render, 1000);
	return () => clearInterval(timer);
}