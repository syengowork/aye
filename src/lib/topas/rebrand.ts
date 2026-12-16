import rawAyeshaMapData from './ayeshaMapData.json';

interface VmapPoi {
  name: string;
  kind: string;
  x: number;
  y: number;
  d: number;
}

interface VmapData {
  w: number;
  h: number;
  bar: [number, number];
  roads: Array<{ w: number; d: number; dash: boolean; p: number[] }>;
  buildings: Array<{ d: number; p: number[] }>;
  water: Array<{ w: number; d: number; p: number[] }>;
  pois: VmapPoi[];
}

const ayeshaMapData = rawAyeshaMapData as unknown as VmapData;

const BRAND = {
  amber: '#D38203',
  caramel: '#B86B04',
  cinnamon: '#7A380C',
  honey: '#E8A328',
  espresso: '#3E1803',
  cream: '#FAF6E8',
} as const;

const AYESHA_PATHS = `
  <g class="ayesha-wordmark">
    <path fill="currentColor" fill-rule="evenodd" d="M67.6,108.9 L135.1,100.7 Q148.2,99.1 150.2,112.1 L258.1,546.7 Q261.2,558.7 248.9,560.2 L206.3,565.4 Q194.9,566.8 192.6,555.6 L174.8,489.9 Q172.5,478.9 161.4,480.2 L134.0,483.6 Q122.9,485.0 122.9,496.2 L122.9,564.4 Q122.9,575.6 111.7,577.0 L69.3,582.2 Q56.9,583.7 57.5,571.2 L55.8,122.3 Q55.7,110.4 67.6,108.9 Z M123.7,274.2 L114.6,404.9 Q113.8,416.6 125.5,415.1 L153.5,411.7 Q165.1,410.3 161.4,399.2 L129.4,274.8 Q126.4,264.0 123.7,274.2 Z"/>
    <path fill="currentColor" d="M276.8,62.7 L318.7,66.4 Q330.6,67.5 332.0,79.4 L339.0,264.0 Q340.1,280.1 345.0,264.5 L383.6,84.0 Q386.4,72.3 398.3,73.4 L440.2,77.1 Q453.4,78.2 449.9,90.9 L372.5,341.4 Q368.9,352.9 367.8,364.8 L353.5,529.3 Q352.4,541.2 340.5,540.2 L294.5,536.1 Q282.6,535.1 283.7,523.2 L298.0,358.7 Q299.1,346.8 296.4,335.1 L262.4,73.7 Q260.7,61.3 276.8,62.7 Z"/>
    <path fill="currentColor" d="M489.8,85.3 L641.6,77.3 Q653.6,76.7 654.2,88.7 L657.2,144.6 Q657.8,156.6 645.8,157.2 L561.9,161.7 Q549.9,162.3 550.5,174.3 L555.3,265.1 Q555.9,277.1 567.9,276.5 L635.8,272.9 Q647.8,272.3 648.4,284.3 L651.3,338.2 Q651.9,350.2 639.9,350.8 L572.0,354.4 Q560.0,355.0 560.6,367.0 L565.5,459.8 Q566.1,471.8 578.1,471.2 L664.0,466.7 Q676.0,466.1 676.6,478.1 L679.6,534.0 Q680.2,546.0 668.2,546.6 L514.4,554.7 Q502.4,555.3 501.8,543.3 L478.4,97.9 Q477.8,85.9 489.8,85.3 Z"/>
    <path fill="currentColor" d="M708.5,391.4 Q707.2,379.7 719.1,380.5 L759.1,383.4 Q771.0,384.2 770.8,396.2 C770.5,436.0 776.2,474.0 794.5,475.5 C812.8,477.0 823.2,456.4 820.1,427.7 C816.4,394.2 798.0,368.0 778.5,337.2 C746.2,286.0 714.8,252.4 716.4,196.0 C718.6,120.4 761.0,76.8 818.0,80.4 C873.5,83.8 906.8,128.6 899.2,197.8 L895.0,228.5 Q893.4,240.3 881.5,239.5 L841.4,236.7 Q829.5,235.9 830.3,223.9 C832.8,186.4 828.4,154.0 809.6,152.6 C791.4,151.2 780.4,173.0 781.9,200.5 C783.6,232.0 804.6,260.4 826.5,293.5 C858.0,341.0 891.5,375.6 887.0,434.2 C881.2,510.0 838.6,552.8 781.5,548.4 C724.4,544.0 695.0,498.8 701.4,434.0 Z"/>
    <path fill="currentColor" d="M927.8,76.9 L969.7,73.9 Q981.7,73.1 982.5,85.1 L994.5,255.6 Q995.3,267.6 1007.3,266.8 L1027.2,265.4 Q1039.2,264.6 1038.4,252.6 L1026.3,82.0 Q1025.5,70.0 1037.5,69.2 L1079.4,66.2 Q1091.4,65.4 1092.2,77.4 L1123.4,522.3 Q1124.2,534.3 1112.2,535.1 L1070.3,538.1 Q1058.3,538.9 1057.5,526.9 L1045.5,356.4 Q1044.7,344.4 1032.7,345.2 L1012.8,346.6 Q1000.8,347.4 1001.6,359.4 L1013.7,530.0 Q1014.5,542.0 1002.5,542.8 L960.6,545.8 Q948.6,546.6 947.8,534.6 L916.6,89.7 Q915.8,77.7 927.8,76.9 Z"/>
    <path fill="currentColor" fill-rule="evenodd" d="M1252.7,98.7 L1320.4,105.9 Q1333.5,107.2 1333.6,120.4 L1334.9,567.9 Q1334.9,580.4 1322.5,579.1 L1283.2,574.6 Q1271.3,573.3 1271.2,561.3 L1270.8,494.7 Q1270.7,482.7 1258.8,481.4 L1234.9,479.0 Q1223.0,477.7 1220.4,489.4 L1206.1,554.4 Q1203.6,566.1 1191.7,564.9 L1151.9,560.7 Q1139.2,559.4 1142.2,547.0 L1238.1,109.4 Q1240.8,97.5 1252.7,98.7 Z M1267.8,274.0 L1232.8,397.7 Q1229.2,409.0 1241.1,410.3 L1267.0,413.0 Q1278.9,414.2 1278.0,402.2 L1270.4,274.5 Q1269.6,263.2 1267.8,274.0 Z"/>
  </g>
`;

const CHAR_WIDTHS: Record<string, number> = {
  I: 0.62,
  ' ': 0.85,
  '·': 0.72,
  '•': 0.72,
  M: 1.24,
  W: 1.32,
  A: 1.05,
  H: 1.05,
  D: 1.04,
  O: 1.06,
  N: 1.04,
  Y: 0.98,
  E: 0.95,
  L: 0.9,
  T: 0.94,
  S: 0.96,
  V: 1.0,
  B: 1.0,
  R: 1.02,
  K: 1.0,
};

function buildDottedRing(cx: number, cy: number, r: number, count = 96, dotR = 2.1): string {
  const dots: string[] = [];
  for (let i = 0; i < count; i++) {
    const ang = (2 * Math.PI * i) / count;
    const x = (cx + r * Math.cos(ang)).toFixed(2);
    const y = (cy + r * Math.sin(ang)).toFixed(2);
    dots.push(`<circle cx="${x}" cy="${y}" r="${dotR}"/>`);
  }
  return dots.join('');
}

function buildCurvedArcText(
  text: string,
  cx: number,
  cy: number,
  r: number,
  stepDeg: number,
  top: boolean,
  fontSize: number,
  fill: string,
  groupId: string
): string {
  const chars = [...text];
  const widths = chars.map((ch) => CHAR_WIDTHS[ch] ?? 1.0);
  let pos = 0;
  const centers = widths.map((w) => {
    const c = pos + w * 0.5;
    pos += w;
    return c;
  });
  const half = pos * 0.5;

  const nodes = chars
    .map((ch, idx) => {
      if (ch === ' ') return '';
      const delta = (centers[idx] - half) * stepDeg;
      const theta = top ? -90 + delta : 90 - delta;
      const rot = top ? theta + 90 : theta - 90;
      const rad = (theta * Math.PI) / 180;
      const x = (cx + r * Math.cos(rad)).toFixed(2);
      const y = (cy + r * Math.sin(rad)).toFixed(2);
      const safe = ch === '&' ? '&amp;' : ch;
      return `<text transform="translate(${x},${y}) rotate(${rot.toFixed(2)})" dy="0.35em">${safe}</text>`;
    })
    .filter(Boolean)
    .join('');

  return `<g id="${groupId}" fill="${fill}" font-family="var(--font-esp-sans), 'Montserrat', system-ui, sans-serif" font-size="${fontSize}" font-weight="700" text-anchor="middle">${nodes}</g>`;
}

/**
 * Exact inline version of drop-in-replacements/logo2.svg (transparent circular badge)
 * wired to Next.js Google Font CSS variables so it works cleanly in Server & Client builds.
 */
function buildTopbarLogo2Svg(): string {
  const dots = buildDottedRing(300, 300, 261, 96, 2.1);
  const topArc = buildCurvedArcText(
    'HANDMADE WITH LOVE',
    300,
    300,
    216,
    7.2,
    true,
    22,
    BRAND.cream,
    'topbar-logo2-top-arc'
  );
  const bottomArc = buildCurvedArcText(
    'BY AYESHA',
    300,
    300,
    216,
    8.6,
    false,
    22,
    BRAND.amber,
    'topbar-logo2-bottom-arc'
  );

  return `<svg class="topbar__badge-svg" width="600" height="600" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
  <g id="topbar-logo2-rings" fill="none">
    <circle cx="300" cy="300" r="276" stroke="${BRAND.cream}" stroke-width="3.5"/>
    <circle cx="300" cy="300" r="246" stroke="${BRAND.cream}" stroke-width="1.5" opacity="0.88"/>
    <circle cx="300" cy="300" r="186" stroke="${BRAND.cream}" stroke-width="1.6" opacity="0.72"/>
  </g>
  <g id="topbar-logo2-dots" fill="${BRAND.cream}">${dots}</g>
  <g id="topbar-logo2-stars">
    <path d="M 84.00 291.50 L 86.38 297.62 L 92.50 300.00 L 86.38 302.38 L 84.00 308.50 L 81.62 302.38 L 75.50 300.00 L 81.62 297.62 Z" fill="${BRAND.amber}"/>
    <path d="M 516.00 291.50 L 518.38 297.62 L 524.50 300.00 L 518.38 302.38 L 516.00 308.50 L 513.62 302.38 L 507.50 300.00 L 513.62 297.62 Z" fill="${BRAND.amber}"/>
  </g>
  ${topArc}
  ${bottomArc}
  <g id="topbar-logo2-mixer" transform="translate(226, 146) scale(1.24)">
    <path fill="${BRAND.amber}" fill-rule="evenodd" d="M 17.5 31.5 C 14.5 31.5, 13.5 33.2, 13.5 35.5 C 13.5 37.8, 14.5 39.5, 17.5 39.5 L 18.8 39.5 C 19.8 44.2, 23.8 47.0, 29.5 47.0 L 76.5 47.0 C 88.5 47.0, 96.5 41.2, 96.5 32.8 C 96.5 23.0, 87.5 17.5, 73.0 17.5 L 37.0 17.5 C 25.5 17.5, 19.2 23.2, 18.8 31.5 Z M 23.5 33.6 L 23.5 36.6 L 66.5 36.6 C 67.6 36.6, 68.4 35.9, 68.4 35.1 C 68.4 34.3, 67.6 33.6, 66.5 33.6 Z M 79.0 29.6 A 5.4 5.4 0 1 0 79.0 40.4 A 5.4 5.4 0 1 0 79.0 29.6 Z M 79.0 32.5 A 2.5 2.5 0 1 1 79.0 37.5 A 2.5 2.5 0 1 1 79.0 32.5 Z"/>
    <path fill="${BRAND.amber}" d="M 72.5 49.8 L 90.8 49.8 C 92.2 58.0, 91.8 68.5, 95.8 81.5 C 98.2 89.2, 102.5 93.8, 102.5 98.5 C 102.5 101.8, 99.8 104.0, 96.0 104.0 L 23.5 104.0 C 19.5 104.0, 17.2 101.8, 17.2 98.8 C 17.2 95.6, 19.8 93.5, 24.5 93.5 L 69.5 93.5 C 75.0 93.5, 77.2 89.5, 77.4 81.0 C 77.6 70.5, 76.2 60.0, 72.5 49.8 Z"/>
    <g>
      <rect x="43.8" y="46.5" width="3.4" height="6.8" rx="1.2" fill="${BRAND.amber}"/>
      <rect x="42.2" y="49.5" width="6.6" height="2.4" rx="1.2" fill="${BRAND.amber}"/>
      <g fill="none" stroke="${BRAND.amber}" stroke-width="2.0" stroke-linecap="round">
        <path d="M 45.5 52.5 C 34.5 55.2, 32.5 61.0, 37.2 65.2"/>
        <path d="M 45.5 52.5 C 56.5 55.2, 58.5 61.0, 53.8 65.2"/>
        <path d="M 45.5 52.5 C 39.8 55.8, 39.0 61.2, 41.8 65.2"/>
        <path d="M 45.5 52.5 C 51.2 55.8, 52.0 61.2, 49.2 65.2"/>
        <line x1="45.5" y1="52.5" x2="45.5" y2="65.2"/>
      </g>
    </g>
    <path fill="${BRAND.amber}" fill-rule="evenodd" d="M 21.5 64.5 L 69.5 64.5 C 71.2 64.5, 72.2 65.5, 72.2 66.8 C 72.2 68.1, 71.2 69.0, 69.5 69.0 L 68.0 69.0 C 67.6 80.5, 63.0 88.2, 55.8 91.2 L 35.2 91.2 C 30.2 89.1, 26.5 85.2, 24.6 79.8 C 21.0 81.5, 16.5 81.2, 13.8 78.8 C 11.4 76.6, 11.4 72.8, 13.8 70.5 C 16.2 68.2, 19.8 68.0, 23.0 69.0 L 21.5 69.0 C 19.8 69.0, 18.8 68.1, 18.8 66.8 C 18.8 65.5, 19.8 64.5, 21.5 64.5 Z M 22.8 72.2 C 20.0 71.3, 17.5 71.8, 16.3 73.1 C 15.2 74.3, 15.3 75.8, 16.4 76.7 C 17.8 77.8, 20.6 77.8, 23.5 76.5 C 23.1 75.1, 22.9 73.7, 22.8 72.2 Z M 29.0 72.6 C 28.4 72.6, 28.0 73.2, 28.1 73.9 C 28.8 79.5, 31.4 84.0, 35.5 86.6 C 36.2 87.0, 37.0 86.7, 37.3 86.1 C 37.6 85.4, 37.3 84.6, 36.6 84.2 C 33.1 82.0, 31.1 78.3, 30.5 73.6 C 30.4 73.0, 29.8 72.6, 29.0 72.6 Z"/>
  </g>
  <g id="topbar-logo2-divider">
    <line x1="184" y1="312" x2="282" y2="312" stroke="${BRAND.cream}" stroke-width="1.3" opacity="0.75"/>
    <path d="M 300.00 305.50 L 301.82 310.18 L 306.50 312.00 L 301.82 313.82 L 300.00 318.50 L 298.18 313.82 L 293.50 312.00 L 298.18 310.18 Z" fill="${BRAND.amber}"/>
    <line x1="318" y1="312" x2="416" y2="312" stroke="${BRAND.cream}" stroke-width="1.3" opacity="0.75"/>
  </g>
  <text x="300" y="366" text-anchor="middle" font-family="var(--font-esp-script), 'Dancing Script', 'Brush Script MT', cursive" fill="${BRAND.cream}" font-size="54" font-weight="700">Everything</text>
  <text x="300" y="410" text-anchor="middle" font-family="var(--font-esp-serif), 'Cormorant Garamond', Georgia, serif" fill="${BRAND.cream}" font-size="25" font-weight="700" letter-spacing="5">SPICE &amp; PASTRY</text>
</svg>`;
}

const INTRO_SVG = `<svg class="intro__svg" style="color: var(--esp-cream, ${BRAND.cream})" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1389.96 632.97">${AYESHA_PATHS}</svg>`;

const HERO_SVG = `<svg class="s-hero__logo" style="color: var(--esp-cream, ${BRAND.cream})" data-hero-logo="" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1389.96 632.97">${AYESHA_PATHS}</svg>`;

const TOPBAR_BADGE_SVG = buildTopbarLogo2Svg();

const FOOTER_LOGO_SVG = `<svg class="s-end__logo" aria-label="Ayesha — Handmade with love · Everything spice and pastry" role="img" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1389.96 760">
  <g color="${BRAND.cream}" transform="translate(0, 40)">${AYESHA_PATHS}</g>
</svg>`;

const INTRO_PANELS = `<div class="intro__panels">
		<span style="--c: var(--esp-amber, ${BRAND.amber})"></span>
		<span style="--c: var(--esp-caramel, ${BRAND.caramel})"></span>
		<span style="--c: var(--esp-cinnamon, ${BRAND.cinnamon})"></span>
		<span style="--c: var(--esp-honey, ${BRAND.honey})"></span>
		<span style="--c: var(--esp-espresso, ${BRAND.espresso})"></span>
	</div>`;

const INTRO_MSGS = `<ul class="intro__msgs" style="--n:10">
		<li style="--i:0">Preheating Ayesha’s oven…</li>
		<li style="--i:1">Handmade with love. Almost ready…</li>
		<li style="--i:2">Everything spice and pastry…</li>
		<li style="--i:3">Piping the buttercream rosettes…</li>
		<li style="--i:4">Toasting the signature house spices…</li>
		<li style="--i:5">Planting the AYESHA flags, one by one…</li>
		<li style="--i:6">Folding flaky pastry layers by hand…</li>
		<li style="--i:7">Drizzling the sauces. Worth the wait…</li>
		<li style="--i:8">Sprinkling sugar pearls and sparkle…</li>
		<li style="--i:9">Fresh out of the kitchen. Ready!</li>
		</ul>`;

const MENU_TITLE_MAP: Record<string, { label: string; eyebrow: string; main: string }> = {
  // Row 1 — Savory & Spice
  'le-suisse': { label: 'The Ayesha Burger', eyebrow: 'The Ayesha', main: 'BURGER' },
  'le-piqo': { label: 'Spiced Loaded Fries', eyebrow: 'Spiced', main: 'LOADED FRIES' },
  'le-berger': { label: 'Masala Wings', eyebrow: 'House', main: 'MASALA WINGS' },
  'le-chef': { label: "Chef's Spice Box", eyebrow: 'Chef’s', main: 'SPICE BOX' },
  'le-doux': { label: 'Honey Garlic Glaze', eyebrow: 'Honey Garlic', main: 'GLAZE' },
  'le-pecheur': { label: 'Crispy Samosas', eyebrow: 'Crispy', main: 'SAMOSAS' },
  'le-chalutier': { label: 'Zesty Chicken Sliders', eyebrow: 'Zesty Chicken', main: 'SLIDERS' },
  'le-sudiste': { label: 'Coastal Spice Grill', eyebrow: 'Coastal', main: 'SPICE GRILL' },
  // Row 2 — Sweet & Pastry
  'la-suissesse': { label: 'Velvet Celebration Cake', eyebrow: 'Velvet', main: 'CELEBRATION CAKE' },
  'la-bergere': { label: 'Honey Butter Croissant', eyebrow: 'Honey Butter', main: 'CROISSANT' },
  'la-cheffe': { label: "Ayesha's Signature Bake", eyebrow: 'Ayesha’s', main: 'SIGNATURE BAKE' },
  'la-douce': { label: 'Sweet Vanilla Swirl', eyebrow: 'Sweet Vanilla', main: 'SWIRL' },
  'la-pecheuse': { label: 'Spiced Cinnamon Roll', eyebrow: 'Spiced', main: 'CINNAMON ROLL' },
  'la-chalutiere': { label: 'Caramel Brioche Tart', eyebrow: 'Caramel', main: 'BRIOCHE TART' },
  'la-sudiste': { label: 'Cardamom Swahili Buns', eyebrow: 'Cardamom', main: 'SWAHILI BUNS' },
  'la-forestiere': { label: 'Dark Cocoa Brownie', eyebrow: 'Dark Cocoa', main: 'BROWNIE' },
};

function buildMenuTitleSvg(slug: string, isDecorative: boolean): string {
  const entry = MENU_TITLE_MAP[slug];
  if (!entry) return '';
  const w = Math.max(560, Math.round(entry.main.length * 64 + 140));
  const cx = w / 2;
  const a11y = isDecorative
    ? 'aria-hidden="true" focusable="false"'
    : `role="img" aria-label="${entry.label}"`;

  return `<svg class="ayesha-title-svg" ${a11y} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 170" width="${w}" height="170">
    <text x="${cx}" y="52" text-anchor="middle" font-family="var(--font-esp-script), 'Dancing Script', cursive" fill="${BRAND.espresso}" font-size="44" font-weight="700">${entry.eyebrow}</text>
    <text x="${cx}" y="132" text-anchor="middle" font-family="var(--font-esp-serif), 'Cormorant Garamond', Georgia, serif" fill="${BRAND.cream}" font-size="76" font-weight="700" letter-spacing="3">${entry.main}</text>
  </svg>`;
}

const PINCH_OF_SPICE_SVG = `<svg class="ayesha-lettering ayesha-lettering--amigos" data-sign role="img" aria-label="a pinch of spice, a whole lot of love" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1100 390">
  <g transform="rotate(-3.2 550 195)">
    <path d="M 190 326 Q 545 292, 915 316 Q 740 338, 220 342 Z" fill="${BRAND.amber}" opacity="0.22"/>
    <text x="540" y="148" text-anchor="middle" font-family="var(--font-esp-script), 'Dancing Script', cursive" fill="${BRAND.espresso}" font-size="136" font-weight="700" letter-spacing="-1">a pinch of spice,</text>
    <text x="562" y="294" text-anchor="middle" font-family="var(--font-esp-script), 'Dancing Script', cursive" fill="${BRAND.cinnamon}" font-size="136" font-weight="700" letter-spacing="-1">a whole lot of <tspan fill="${BRAND.amber}">love</tspan></text>
    <path d="M 955 68 L 960 81 L 973 86 L 960 91 L 955 104 L 950 91 L 937 86 L 950 81 Z" fill="${BRAND.amber}"/>
    <path d="M 992 110.5 L 994.7 117.3 L 1001.5 120 L 994.7 122.7 L 992 129.5 L 989.3 122.7 L 982.5 120 L 989.3 117.3 Z" fill="${BRAND.honey}"/>
    <path d="M 128 252 L 131.6 261.4 L 141 265 L 131.6 268.6 L 128 278 L 124.4 268.6 L 115 265 L 124.4 261.4 Z" fill="${BRAND.amber}"/>
  </g>
</svg>`;

const BAKED_WITH_LOVE_SVG = `<svg class="ayesha-lettering ayesha-lettering--def" data-sign role="img" aria-label="baked and spiced with love" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 320">
  <g transform="rotate(-4.5 450 160)">
    <text x="445" y="138" text-anchor="middle" font-family="var(--font-esp-script), 'Dancing Script', cursive" fill="${BRAND.espresso}" font-size="112" font-weight="700">baked &amp; spiced</text>
    <text x="480" y="246" text-anchor="middle" font-family="var(--font-esp-script), 'Dancing Script', cursive" fill="${BRAND.amber}" font-size="108" font-weight="700">with love.</text>
    <path d="M 160 278 Q 450 250, 765 270" fill="none" stroke="${BRAND.espresso}" stroke-width="6.5" stroke-linecap="round" opacity="0.72"/>
    <path d="M 795 183 L 799.2 193.8 L 810 198 L 799.2 202.2 L 795 213 L 790.8 202.2 L 780 198 L 790.8 193.8 Z" fill="${BRAND.amber}"/>
    <path d="M 115 90 L 118.4 98.6 L 127 102 L 118.4 105.4 L 115 114 L 111.6 105.4 L 103 102 L 111.6 98.6 Z" fill="${BRAND.honey}"/>
  </g>
</svg>`;

const HOURS_SIGN_SVG = `<p class="s-hours__sign">
	<span class="sr-only">Handmade with love — Everything spice and pastry</span>
	<svg data-sign="" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 180" fill="currentColor">
		<text x="460" y="122" text-anchor="middle" font-family="var(--font-esp-script), 'Dancing Script', cursive" font-size="116" font-weight="700">crafted fresh daily.</text>
	</svg>
</p>`;

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function buildAyeshaMapHtml(data: VmapData): string {
  const { w, h, bar, pois } = data;
  const barLeft = ((bar[0] / w) * 100).toFixed(2);
  const barTop = ((bar[1] / h) * 100).toFixed(2);

  const poiSpans = (pois || [])
    .filter((p) => p.kind === 'poi')
    .map((p, idx) => {
      const left = ((p.x / w) * 100).toFixed(2);
      const top = ((p.y / h) * 100).toFixed(2);
      return `<span class="vmap__poi vmap__poi--${idx + 1}" style="left:${left}%;top:${top}%" data-d="${p.d}">${escapeHtml(p.name)}</span>`;
    })
    .join('\n\t\t\t\t\t');

  return `<figure class="vmap" data-map data-vmap aria-label="Map of Ayesha Kitchen — Everything Spice and Pastry in Nairobi">
				<div class="vmap__frame">
					<img src="/assets/img/map/ayesha-sat.webp" alt="" loading="lazy" decoding="async" width="${w}" height="${h}" class="vmap__sat">
					<span class="vmap__tint" aria-hidden="true"></span>
					<canvas class="vmap__lines" data-vmap-canvas aria-hidden="true"></canvas>
					<span class="vmap__bar" style="left:${barLeft}%;top:${barTop}%" data-d="0">
						<span class="vmap__ripple" aria-hidden="true"></span>
						<span class="vmap__ripple vmap__ripple--2" aria-hidden="true"></span>
						<span class="vmap__pin" aria-hidden="true"><b>A</b></span>
						<span class="vmap__aqui">Here! <small>Ayesha Kitchen</small></span>
					</span>
					${poiSpans}
				</div>
				<figcaption class="vmap__credit">Map © OpenStreetMap contributors · Imagery © Mapbox</figcaption>
			</figure>
			<script type="application/json" id="vmap-data">${JSON.stringify(data)}</script>`;
}

const HALAL_COFFEE_ICON = `<svg class="marquee__icon" aria-hidden="true" focusable="false" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M22 10c-3 4 3 6 0 10M32 8c-3 4 3 6 0 10M42 10c-3 4 3 6 0 10"/>
  <path d="M16 24h32l-4 30a4 4 0 0 1-4 3H24a4 4 0 0 1-4-3l-4-30Z"/>
  <path d="M13 24h38M19 36h26M20 46h24"/>
</svg>`;

const HALAL_JUICE_ICON = `<svg class="marquee__icon" aria-hidden="true" focusable="false" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">
  <rect x="25" y="7" width="14" height="7" rx="2"/>
  <path d="M27 14v6c0 4-9 8-9 15v18a5 5 0 0 0 5 5h18a5 5 0 0 0 5-5V35c0-7-9-11-9-15v-6"/>
  <path d="M18 39h28M18 49h28"/>
</svg>`;

const HALAL_PASTRY_BUBBLE_ICON = `<svg aria-hidden="true" focusable="false" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">
  <path d="M14 42c0-11 8-20 18-20s18 9 18 20"/>
  <path d="M10 42h44a4 4 0 0 1 0 8H10a4 4 0 0 1 0-8Z"/>
  <path d="M24 23c2 5 2 12 0 19M40 23c-2 5-2 12 0 19M32 14v4"/>
</svg>`;

function buildStandMixerIcon(extraClass = ''): string {
  const cls = extraClass ? `${extraClass} ayesha-mixer-icon` : 'ayesha-mixer-icon';
  return `<svg class="${cls}" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <g class="ayesha-mixer__body">
    <path class="ayesha-mixer__head" fill="currentColor" fill-rule="evenodd" d="M 17.5 31.5 C 14.5 31.5, 13.5 33.2, 13.5 35.5 C 13.5 37.8, 14.5 39.5, 17.5 39.5 L 18.8 39.5 C 19.8 44.2, 23.8 47.0, 29.5 47.0 L 76.5 47.0 C 88.5 47.0, 96.5 41.2, 96.5 32.8 C 96.5 23.0, 87.5 17.5, 73.0 17.5 L 37.0 17.5 C 25.5 17.5, 19.2 23.2, 18.8 31.5 Z M 23.5 33.6 L 23.5 36.6 L 66.5 36.6 C 67.6 36.6, 68.4 35.9, 68.4 35.1 C 68.4 34.3, 67.6 33.6, 66.5 33.6 Z M 79.0 29.6 A 5.4 5.4 0 1 0 79.0 40.4 A 5.4 5.4 0 1 0 79.0 29.6 Z M 79.0 32.5 A 2.5 2.5 0 1 1 79.0 37.5 A 2.5 2.5 0 1 1 79.0 32.5 Z"/>
    <path class="ayesha-mixer__base" fill="currentColor" d="M 72.5 49.8 L 90.8 49.8 C 92.2 58.0, 91.8 68.5, 95.8 81.5 C 98.2 89.2, 102.5 93.8, 102.5 98.5 C 102.5 101.8, 99.8 104.0, 96.0 104.0 L 23.5 104.0 C 19.5 104.0, 17.2 101.8, 17.2 98.8 C 17.2 95.6, 19.8 93.5, 24.5 93.5 L 69.5 93.5 C 75.0 93.5, 77.2 89.5, 77.4 81.0 C 77.6 70.5, 76.2 60.0, 72.5 49.8 Z"/>
    <g class="ayesha-mixer__whisk">
      <rect x="43.8" y="46.5" width="3.4" height="6.8" rx="1.2" fill="currentColor"/>
      <rect x="42.2" y="49.5" width="6.6" height="2.4" rx="1.2" fill="currentColor"/>
      <g class="ayesha-mixer__beater" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
        <path d="M 45.5 52.5 C 34.5 55.2, 32.5 61.0, 37.2 65.2"/>
        <path d="M 45.5 52.5 C 56.5 55.2, 58.5 61.0, 53.8 65.2"/>
        <path d="M 45.5 52.5 C 39.8 55.8, 39.0 61.2, 41.8 65.2"/>
        <path d="M 45.5 52.5 C 51.2 55.8, 52.0 61.2, 49.2 65.2"/>
        <line x1="45.5" y1="52.5" x2="45.5" y2="65.2"/>
      </g>
    </g>
    <path class="ayesha-mixer__bowl" fill="currentColor" fill-rule="evenodd" d="M 21.5 64.5 L 69.5 64.5 C 71.2 64.5, 72.2 65.5, 72.2 66.8 C 72.2 68.1, 71.2 69.0, 69.5 69.0 L 68.0 69.0 C 67.6 80.5, 63.0 88.2, 55.8 91.2 L 35.2 91.2 C 30.2 89.1, 26.5 85.2, 24.6 79.8 C 21.0 81.5, 16.5 81.2, 13.8 78.8 C 11.4 76.6, 11.4 72.8, 13.8 70.5 C 16.2 68.2, 19.8 68.0, 23.0 69.0 L 21.5 69.0 C 19.8 69.0, 18.8 68.1, 18.8 66.8 C 18.8 65.5, 19.8 64.5, 21.5 64.5 Z M 22.8 72.2 C 20.0 71.3, 17.5 71.8, 16.3 73.1 C 15.2 74.3, 15.3 75.8, 16.4 76.7 C 17.8 77.8, 20.6 77.8, 23.5 76.5 C 23.1 75.1, 22.9 73.7, 22.8 72.2 Z M 29.0 72.6 C 28.4 72.6, 28.0 73.2, 28.1 73.9 C 28.8 79.5, 31.4 84.0, 35.5 86.6 C 36.2 87.0, 37.0 86.7, 37.3 86.1 C 37.6 85.4, 37.3 84.6, 36.6 84.2 C 33.1 82.0, 31.1 78.3, 30.5 73.6 C 30.4 73.0, 29.8 72.6, 29.0 72.6 Z"/>
    <g class="ayesha-mixer__sparks" fill="currentColor">
      <path d="M 106 20 L 107.8 24.2 L 112 26 L 107.8 27.8 L 106 32 L 104.2 27.8 L 100 26 L 104.2 24.2 Z"/>
      <circle cx="24" cy="14" r="2.2"/>
      <circle cx="96" cy="12" r="1.8"/>
    </g>
  </g>
</svg>`;
}

export function applyAyeshaBrand(html: string): string {
  let out = html;

  // 1. Intro curtain panels & inline brand SVG wordmarks (circular logo2.svg top-left)
  out = out.replace(/<div class="intro__panels">[\s\S]*?<\/div>/, INTRO_PANELS);
  out = out.replace(/<svg class="intro__svg"[\s\S]*?<\/svg>/, INTRO_SVG);
  out = out.replace(/<svg class="s-hero__logo"[\s\S]*?<\/svg>/, HERO_SVG);
  out = out.replace(
    /<a class="topbar__logo"[^>]*>\s*<svg[\s\S]*?<\/svg>\s*<\/a>/,
    `<a class="topbar__logo" href="#top" aria-label="Everything Spice &amp; Pastry by Ayesha — back to top" data-magnetic data-cursor-text="Home">\n\t\t${TOPBAR_BADGE_SVG}\n\t</a>`
  );
  out = out.replace(/<svg class="s-end__logo"[\s\S]*?<\/svg>/, FOOTER_LOGO_SVG);

  // 2. Local hero background Ayesha typography wallpaper
  out = out.replace(
    /src="[^"]*\/img\/fonds\/motif-typo-4x5-rouge\.svg"/,
    'src="/assets/img/fonds/motif-typo-4x5-rouge.svg"'
  );

  // 3. Intro curtain & skip link
  out = out.replace(
    '<a class="skip" href="#contenu">Aller au contenu</a>',
    '<a class="skip" href="#contenu">Skip to content</a>'
  );
  out = out.replace(/<ul class="intro__msgs"[^>]*>[\s\S]*?<\/ul>/, INTRO_MSGS);
  out = out.replace(
    '<p class="intro__done" data-intro-done>¡Listo! ¡Vamos!</p>',
    '<p class="intro__done" data-intro-done>Fresh &amp; ready!</p>'
  );
  out = out.replace(
    '<p class="intro__word">¡Vaaaamos!</p>',
    '<p class="intro__word">AYESHA!</p>'
  );

  // 4. Topbar status & CTA link
  out = out.replace(
    '<span data-status-text>MER &amp; JEU dès 18H30 · VEN dès 17H00</span>',
    '<span data-status-text>TUE – FRI 09:00–20:00 · SAT &amp; SUN 10:00–21:00</span>'
  );
  out = out.replace(
    /<a class="topbar__link"[^>]*>[\s\S]*?<\/a>/,
    `<a class="topbar__link" href="#acces" data-magnetic data-cursor-text="Order!">
		<span>Order &amp; Visit</span>
		<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
	</a>`
  );

  // 5. Hero kicker, screen-reader title, tagline, countdown, stamp ring & scroll cue
  out = out.replace(
    /<p class="s-hero__kicker" data-reveal>[\s\S]*?<\/p>/,
    `<p class="s-hero__kicker" data-reveal>
		<span class="s-hero__by">Handmade with love</span>
		<span>Nairobi · KE</span>
	</p>`
  );
  out = out.replace(
    '<span class="sr-only">Tòpas by Topaze — Tapas &amp; Bar à Vicques</span>',
    '<span class="sr-only">Ayesha — Handmade with love · Everything spice and pastry</span>'
  );
  out = out.replace(
    '<p class="s-hero__tagline" data-split-lines>Découvrez la nouvelle cuisine hispano-suisse du Topaze.</p>',
    '<p class="s-hero__tagline" data-split-lines>Everything spice and pastry.</p>'
  );
  out = out.replaceAll(
    'data-summary="MER &amp; JEU dès 18H30 · VEN dès 17H00"',
    'data-summary="TUE – FRI 09:00–20:00 · SAT &amp; SUN 10:00–21:00"'
  );
  out = out.replace(
    /<p class="countdown__label" data-cd-label>[\s\S]*?<\/p>/g,
    '<p class="countdown__label" data-cd-label>Handmade with love · Open Tue – Sun</p>'
  );
  out = out.replaceAll('<i>jours</i>', '<i>days</i>');
  out = out.replaceAll(
    '<span lang="es" data-open-k>¡Tòpas!</span>',
    '<span data-open-k>Ayesha!</span>'
  );
  out = out.replaceAll(
    '<span data-open-text>MER &amp; JEU dès 18H30 · VEN dès 17H00</span>',
    '<span data-open-text>TUE – FRI 09:00–20:00 · SAT &amp; SUN 10:00–21:00</span>'
  );
  out = out.replace(
    '<textPath href="#stamp-circle">TAPAS &amp; BAR · BY TOPAZE · ¡VAMOS! · UNA MÁS ·</textPath>',
    '<textPath href="#stamp-circle">HANDMADE WITH LOVE · EVERYTHING SPICE &amp; PASTRY · AYESHA · </textPath>'
  );
  out = out.replace(
    '<a class="s-hero__scroll" href="#definition" data-cursor-text="¡Vamos!">',
    '<a class="s-hero__scroll" href="#definition" data-cursor-text="Explore!">'
  );

  // Anchor the rotating mixer stamp inside <h1> as a true superscript to the last "A" in AYESHA
  const stampMatch = out.match(
    /<div class="stamp s-hero__stamp" aria-hidden="true">[\s\S]*?<\/div>/
  );
  if (stampMatch) {
    const stampSpan = stampMatch[0]
      .replace('<div class="stamp s-hero__stamp"', '<span class="stamp s-hero__stamp"')
      .replace(/<\/div>$/, '</span>');
    out = out.replace(stampMatch[0], '');
    out = out.replace(
      /(<h1 class="s-hero__title">[\s\S]*?)(<\/h1>)/,
      `$1\n\t\t${stampSpan}\n\t$2`
    );
  }

  // 6. Double Marquee (both .marquee__group duplicates stay synced)
  out = out.replace(
    'aria-label="Pinchos, cazuelas, cerveza"',
    'aria-label="Ayesha — Handmade with love, everything spice and pastry"'
  );
  out = out.replaceAll('<span class="marquee__word" lang="es">Pinchos</span>', '<span class="marquee__word">Custom Cakes</span>');
  out = out.replaceAll('<span class="marquee__word" lang="es">Cazuelas</span>', '<span class="marquee__word">Spiced Pastry</span>');
  out = out.replaceAll('<span class="marquee__word" lang="es">Cerveza</span>', '<span class="marquee__word">Loaded Boxes</span>');
  out = out.replaceAll('<span class="marquee__word marquee__word--alt" lang="es">¡Vamos!</span>', '<span class="marquee__word marquee__word--alt">Handmade!</span>');
  out = out.replaceAll('<span class="marquee__word" lang="es">Un poco de todo</span>', '<span class="marquee__word">Handmade with love</span>');
  out = out.replaceAll('<span class="marquee__word" lang="es">Mucho de bueno</span>', '<span class="marquee__word">Everything spice and pastry</span>');
  out = out.replaceAll('<span class="marquee__word" lang="es">Una más y nos vamos</span>', '<span class="marquee__word">Fresh from Ayesha’s kitchen</span>');

  // 7. Definition stamp-card (#definition)
  out = out.replace('<h2 class="s-def__word">Tòpas</h2>', '<h2 class="s-def__word">Ayesha</h2>');
  out = out.replace(
    '<p class="s-def__phon"><span>[TÒ-PAS]</span> nom masculin • <em>presque espagnol</em></p>',
    '<p class="s-def__phon"><span>[A-YE-SHA]</span> noun • <em>everything spice and pastry</em></p>'
  );
  out = out.replace(
    /<p class="s-def__text" data-words>[\s\S]*?<\/p>/,
    `<p class="s-def__text" data-words>
			A warm kitchen where every celebration cake, golden flaky pastry, and bold spiced bite is <mark>handmade with love</mark>. Built around the joyful promise of <mark>“everything spice and pastry”</mark> — rich buttercream swirls, fragrant house spice blends, and treats that disappear faster than planned.
		</p>`
  );
  out = out.replace(
    /<p class="s-def__syn">[\s\S]*?<\/p>/,
    '<p class="s-def__syn"><strong>Synonyms :</strong> <mark>handmade with love</mark>, buttercream craft, bold house spice</p>'
  );
  out = out.replace('<p class="s-def__sign" lang="es">', '<p class="s-def__sign">');

  // 8. Build section (#pincho — synced to Burger layer-by-layer + Loaded Fries assembly)
  out = out.replace('<p class="s-build__kicker">Pinchos · Cazuelas</p>', '<p class="s-build__kicker">Craft Burgers · Loaded Fries</p>');
  out = out.replace(
    '<h2 class="s-build__title" data-split-chars>Un pincho,<br>c’est simple.</h2>',
    '<h2 class="s-build__title" data-split-chars>Stacked fresh,<br>layer by layer.</h2>'
  );
  out = out.replace('<span class="s-build__name" lang="es">El pan</span>', '<span class="s-build__name">Brioche Bun</span>');
  out = out.replace('<span class="s-build__desc">Une tranche de pain, dorée.</span>', '<span class="s-build__desc">Buttery toasted heel &amp; house sauce.</span>');
  out = out.replace('<span class="s-build__name" lang="es">La raclette</span>', '<span class="s-build__name">Spiced Patty</span>');
  out = out.replace('<span class="s-build__desc">Qui fond. Lentement.</span>', '<span class="s-build__desc">Flame-seared, juicy &amp; bold.</span>');
  out = out.replace('<span class="s-build__name" lang="es">El pepinillo</span>', '<span class="s-build__name">Melted Cheddar</span>');
  out = out.replace('<span class="s-build__desc">Le cornichon, croquant.</span>', '<span class="s-build__desc">Rich golden melt over the sear.</span>');
  out = out.replace('<span class="s-build__name" lang="es">La cebolla</span>', '<span class="s-build__name">Fresh Crunch</span>');
  out = out.replace('<span class="s-build__desc">Un oignon grelot, tout rond.</span>', '<span class="s-build__desc">Crisp lettuce, heirloom tomato &amp; pickles.</span>');
  out = out.replace('<span class="s-build__name" lang="es">¡El pic!</span>', '<span class="s-build__name">Sesame Crown</span>');
  out = out.replace('<span class="s-build__desc">Planté. Prêt. ¡Vamos!</span>', '<span class="s-build__desc">Crowned, skewered &amp; handmade with love.</span>');

  out = out.replace(
    /<img[^>]*titres\/le-suisse\.svg[^>]*>/,
    `<svg aria-label="The Ayesha Burger" role="img" viewBox="0 0 460 112" xmlns="http://www.w3.org/2000/svg">
      <text x="456" y="44" text-anchor="end" font-family="var(--font-esp-script), 'Dancing Script', cursive" fill="#E8A328" font-size="40" font-weight="700">The Ayesha</text>
      <text x="456" y="96" text-anchor="end" font-family="Archivo, 'Arial Black', sans-serif" fill="#FAF6E8" font-size="56" font-weight="900" letter-spacing="1">BURGER</text>
    </svg>`
  );
  out = out.replace(
    '<p>Sur son pain, planté sur son pic.<br>À manger en une ou deux bouchées.</p>',
    '<p>Stacked warm on toasted brioche.<br>Spiced, melty &amp; handmade with love.</p>'
  );

  out = out.replace('<p class="s-build__twist-k">Même recette, autre façon</p>', '<p class="s-build__twist-k">Same spice, extra indulgence</p>');
  out = out.replace(
    /<img[^>]*titres\/la-suissesse\.svg[^>]*>/,
    `<svg aria-label="Loaded Fries" role="img" viewBox="0 0 460 112" xmlns="http://www.w3.org/2000/svg">
      <text x="456" y="44" text-anchor="end" font-family="var(--font-esp-script), 'Dancing Script', cursive" fill="#E8A328" font-size="40" font-weight="700">Sauced &amp; Spiced</text>
      <text x="456" y="96" text-anchor="end" font-family="Archivo, 'Arial Black', sans-serif" fill="#FAF6E8" font-size="52" font-weight="900" letter-spacing="1">LOADED FRIES</text>
    </svg>`
  );
  out = out.replace(
    '<p>Sur pommes de terre,<br>servie dans sa petite cocotte.</p>',
    '<p>Golden crinkle fries, melted cheddar<br>&amp; signature sauces drizzled on top.</p>'
  );

  // 9. Gallery section (#photos)
  out = out.replace(
    '<p class="s-gallery__giant" aria-hidden="true" data-gallery-giant><span lang="es">Mucho</span> délicieuse</p>',
    '<p class="s-gallery__giant" aria-hidden="true" data-gallery-giant><span>Handmade</span> with love</p>'
  );
  out = out.replace(
    '<p class="s-gallery__kicker">La cuisine hispano-suisse du Topaze</p>',
    '<p class="s-gallery__kicker">Everything spice and pastry · Ayesha</p>'
  );
  out = out.replace(
    '<h2 class="s-gallery__title" data-split-chars>Mucho<br>délicieuse.</h2>',
    '<h2 class="s-gallery__title" data-split-chars>Handmade<br>with love.</h2>'
  );
  out = out.replace(
    /<div class="card card--end">[\s\S]*?<\/div>/,
    `<div class="card card--end">
				<p>Taste the magic!</p>
				<span>Everything spice and pastry.</span>
			</div>`
  );

  // 10. Menu names ticker (.s-names)
  out = out.replace('<p class="s-names__k">Pas de carte ici.</p>', '<p class="s-names__k">Everything spice and pastry.</p>');
  out = out.replace(
    '<h2 class="s-names__title" data-split-chars>Seize noms,<br>un seul conseil&nbsp;:</h2>',
    '<h2 class="s-names__title" data-split-chars>Fresh daily,<br>made for you&nbsp;:</h2>'
  );
  out = out.replace(
    '<p class="s-names__cta"><span lang="es">¡Ven a probar!</span> <span class="s-names__fr">La carte&nbsp;? Elle t’attend au bar.</span></p>',
    '<p class="s-names__cta"><span>Handmade with love!</span> <span class="s-names__fr">Custom cakes, flaky pastries &amp; spice boxes to order.</span></p>'
  );

  // 11. Community / Story section (#amigos)
  out = out.replace('<p class="s-amigos__k">Synonyme : bande d’amigos</p>', '<p class="s-amigos__k">Everything spice and pastry</p>');
  out = out.replace('<h2 class="s-amigos__title" lang="es">', '<h2 class="s-amigos__title">');
  out = out.replace(
    '<p class="duo__caption"><span>Dessiné par Piqo</span><span>Vécu au Topaze</span></p>',
    '<p class="duo__caption"><span>Handmade with love</span><span>Crafted by Ayesha</span></p>'
  );
  out = out.replace('<figcaption lang="es">¡Salud!</figcaption>', '<figcaption>Sweet &amp; Spiced!</figcaption>');
  out = out.replace(
    /<p class="s-amigos__how">[\s\S]*?<\/p>/,
    `<p class="s-amigos__how">
		<span><b>1</b> Choose your cake or spice box</span>
		<span><b>2</b> Handmade fresh to order</span>
		<span><b>3</b> Share the love <em>(or keep it all)</em></span>
	</p>`
  );

  // 12. Hours section (#horaires — ISO weekdays: 1 = Mon .. 7 = Sun)
  out = out.replace(
    '<p class="s-hours__k">La cuisine est ouverte</p>',
    '<p class="s-hours__k">Fresh from the kitchen <span class="s-hours__halal">100% Halal</span></p>'
  );
  out = out.replace('<h2 class="s-hours__title" data-split-chars>Horaires</h2>', '<h2 class="s-hours__title" data-split-chars>Opening Hours</h2>');
  out = out.replace('data-days="3,4"', 'data-days="2,3,4,5"');
  out = out.replace('<dt class="hours__days">MER &amp; JEU</dt>', '<dt class="hours__days">TUE – FRI</dt>');
  out = out.replace('<span>18H30</span>', '<span>09:00</span>');
  out = out.replace('<span>22H30</span>', '<span>20:00</span>');
  out = out.replace('data-days="5"', 'data-days="6,7"');
  out = out.replace('<dt class="hours__days">VEN</dt>', '<dt class="hours__days">SAT &amp; SUN</dt>');
  out = out.replace('<span>17H00</span>', '<span>10:00</span>');
  out = out.replace('<span>22H30</span>', '<span>21:00</span>');
  out = out.replaceAll('<span class="sr-only">à</span>', '<span class="sr-only">to</span>');
  out = out.replaceAll('<span class="hours__today" lang="es">¡Hoy!</span>', '<span class="hours__today">Today!</span>');
  out = out.replace(/<p class="s-hours__sign"[^>]*>[\s\S]*?<\/p>/, HOURS_SIGN_SVG);

  // 13. Visit / Location section (#acces)
  out = out.replaceAll(
    '<span>Vicques · Jura · <em>¡Aquí!</em> · </span>',
    '<span>Ayesha · Handmade with love · <em>Everything spice &amp; pastry!</em> · </span>'
  );
  out = out.replace('<p class="s-visit__k">Tòpas, c’est au</p>', '<p class="s-visit__k">Handmade with love at</p>');
  out = out.replace(
    '<h2 class="s-visit__title" data-split-chars data-jelly>Bar Le<br>Topaze</h2>',
    '<h2 class="s-visit__title" data-split-chars data-jelly>Ayesha<br>Kitchen</h2>'
  );
  out = out.replace('<span>Rte Principale 28</span>', '<span>Custom Cakes &amp; Spice Boxes</span>');
  out = out.replace('<span>2824 Vicques</span>', '<span>Nairobi, Kenya</span>');
  out = out.replace(
    'href="https://www.google.com/maps/search/?api=1&#038;query=Bar%20Le%20Topaze%2C%20Rte%20Principale%2028%2C%202824%20Vicques"',
    'href="https://www.google.com/maps/search/?api=1&amp;query=Nairobi%2C%20Kenya"'
  );
  out = out.replace('data-cursor-text="¡Vamos!"', 'data-cursor-text="Let’s go!"');
  out = out.replace('<span>Itinéraire</span>', '<span>Directions</span>');
  out = out.replace('href="tel:+41324356415"', 'href="tel:+254700000000"');
  out = out.replace('data-cursor-text="¿Hola?"', 'data-cursor-text="Call us!"');
  out = out.replace('<span>032 435 64 15</span>', '<span>+254 700 000 000</span>');
  out = out.replaceAll('href="https://www.instagram.com/topas_food/"', 'href="https://www.instagram.com/ayesha_kitchen/"');
  out = out.replaceAll('href="https://www.instagram.com/barletopaze/"', 'href="https://www.instagram.com/ayesha_cakes/"');
  out = out.replaceAll('data-cursor-text="¡Síguenos!"', 'data-cursor-text="Follow!"');
  out = out.replaceAll('@topas_food', '@ayesha_kitchen');
  out = out.replaceAll('@barletopaze', '@ayesha_cakes');

  // Visit feature bubbles
  out = out.replace('aria-label="Sur place"', 'aria-label="What we craft"');
  out = out.replace('<span>Terrasse</span>', '<span>Custom Cakes</span>');
  out = out.replace('<span>Cerveza &amp; vino</span>', '<span>Fresh Pastries</span>');
  out = out.replace('<span>Un poco picante</span>', '<span>Signature Spice</span>');
  out = out.replace('<span>Twint</span>', '<span>M-Pesa</span>');

  // Interactive map: use generated Nairobi map once populated; otherwise keep existing blueprint safely branded
  if (Array.isArray(ayeshaMapData.roads) && ayeshaMapData.roads.length > 0) {
    out = out.replace(
      /<figure class="vmap"[\s\S]*?<script type="application\/json" id="vmap-data">[\s\S]*?<\/script>/,
      buildAyeshaMapHtml(ayeshaMapData)
    );
  } else {
    out = out.replace(
      /aria-label="Plan de Vicques[^"]*"/,
      'aria-label="Map of Ayesha Kitchen — Everything Spice and Pastry"'
    );
    out = out.replace(
      '<span class="vmap__pin" aria-hidden="true"><b>T</b></span>',
      '<span class="vmap__pin" aria-hidden="true"><b>A</b></span>'
    );
    out = out.replace(
      '<span class="vmap__aqui" lang="es">¡Aquí! <small>Bar Le Topaze</small></span>',
      '<span class="vmap__aqui">Here! <small>Ayesha Kitchen</small></span>'
    );
    out = out.replace(
      '<figcaption class="vmap__credit">Plan © contributeurs OpenStreetMap · Image © swisstopo</figcaption>',
      '<figcaption class="vmap__credit">Map © OpenStreetMap contributors</figcaption>'
    );
  }

  out = out.replace(
    '<textPath href="#visit-ring-path">¡QUE APROVECHE! · RTE PRINCIPALE 28 · VICQUES · </textPath>',
    '<textPath href="#visit-ring-path">HANDMADE WITH LOVE · EVERYTHING SPICE &amp; PASTRY · AYESHA · </textPath>'
  );

  // 14. Footer (.s-end)
  out = out.replace(
    '<a class="s-end__bar" href="https://www.bar-topaze.ch" data-magnetic data-cursor-text="¡Vamos!">',
    '<a class="s-end__bar" href="#acces" data-magnetic data-cursor-text="Order!">'
  );
  out = out.replace(
    '<span class="s-end__bar-k">Le Topaze, c’est aussi la terrasse, les concerts, les quiz…</span>',
    '<span class="s-end__bar-k">Ayesha — celebration cakes, flaky pastries &amp; spiced street food, handmade with love.</span>'
  );
  out = out.replace(
    '<span class="s-end__bar-url">bar-topaze.ch ',
    '<span class="s-end__bar-url">Order from Ayesha '
  );
  out = out.replace(
    '<p class="s-end__trad">Traduction : aux fourneaux, gamin&nbsp;!</p>',
    '<p class="s-end__trad">Everything spice and pastry — handmade with love.</p>'
  );
  out = out.replace(
    '<p class="s-end__big" lang="es" data-end-big aria-label="¡Vaaaamos!"><span aria-hidden="true">¡VAAAAMOS!</span></p>',
    '<p class="s-end__big" data-end-big aria-label="Ayesha!"><span aria-hidden="true">AYESHA!</span></p>'
  );
  out = out.replace(
    '<a href="https://www.bar-topaze.ch/mentions-legales/">Mentions légales</a>',
    '<a href="#acces">Custom Orders</a>'
  );
  out = out.replace('<span>© 2026 Bar Le Topaze</span>', '<span>© 2026 Ayesha</span>');

  // Footer credits
  out = out.replace(
    '<a class="credit" href="https://www.piqo.ch" target="_blank" rel="noopener" data-credit="piqo" data-cursor-text="¡Arte!">',
    '<a class="credit" href="#photos" data-credit="piqo" data-cursor-text="Sweet!">'
  );
  out = out.replace(
    '<span class="credit__fr">Identité visuelle par <b>Piqo</b></span>',
    '<span class="credit__fr"><b>Handmade with love</b> at Ayesha</span>'
  );
  out = out.replace(
    '<span class="credit__es" lang="es" aria-hidden="true">Dibujado a mano por <b>Piqo</b>, con cariño</span>',
    '<span class="credit__es" aria-hidden="true">Baked &amp; spiced fresh by <b>Ayesha</b></span>'
  );
  out = out.replace('<span class="credit__ole" aria-hidden="true">¡Arte!</span>', '<span class="credit__ole" aria-hidden="true">Sweet!</span>');

  out = out.replace(
    '<a class="credit" href="https://www.e-medias.ch" target="_blank" rel="noopener" data-credit="emedias" data-cursor-text="¡Olé!">',
    '<a class="credit" href="#horaires" data-credit="emedias" data-cursor-text="Spiced!">'
  );
  out = out.replace(
    '<span class="credit__fr">Création du site internet par <b>e-Medias</b></span>',
    '<span class="credit__fr"><b>Everything spice and pastry</b></span>'
  );
  out = out.replace(
    '<span class="credit__es" lang="es" aria-hidden="true">Sitio web cocinado por <b>e-Medias</b>, con mucho gusto</span>',
    '<span class="credit__es" aria-hidden="true">Custom cakes &amp; hot boxes — <b>Ayesha</b></span>'
  );
  out = out.replace('<span class="credit__ole" aria-hidden="true">¡Olé!</span>', '<span class="credit__ole" aria-hidden="true">Spiced!</span>');

  out = out.replace(
    '<p class="s-end__hint" data-rain-hint>Psst… touche les pinchos.</p>',
    '<p class="s-end__hint" data-rain-hint>Psst… tap &amp; toss the treats.</p>'
  );

  // 14b. Replace legacy brush-script callouts, all 16 French menu titles, pincho icons, beer/wine icons, & legacy illustrations
  out = out.replace(/<img[^>]*lettrages\/un-poco\.webp[^>]*>/g, PINCH_OF_SPICE_SVG);
  out = out.replace(/<img[^>]*lettrages\/una-mas\.webp[^>]*>/g, BAKED_WITH_LOVE_SVG);

  out = out.replace(
    /<img[^>]*titres\/([a-z0-9-]+)\.webp[^>]*>/gi,
    (match, slug: string) => {
      const key = slug.toLowerCase();
      if (!MENU_TITLE_MAP[key]) return match;
      const isDecorative = /alt=""/.test(match);
      return buildMenuTitleSvg(key, isDecorative);
    }
  );

  // Replace all 5 legacy pincho icons (intro, hero stamp, marquee x2, footer credit) with animated Ayesha Stand Mixer
  out = out.replace(
    /<svg\b[^>]*>(?:(?!<\/svg>)[\s\S])*?id="tp2-clip_1"(?:(?!<\/svg>)[\s\S])*?<\/svg>/,
    buildStandMixerIcon('ayesha-mixer--intro')
  );
  out = out.replace(
    /<svg\b[^>]*>(?:(?!<\/svg>)[\s\S])*?id="tp5-clip_1"(?:(?!<\/svg>)[\s\S])*?<\/svg>/,
    buildStandMixerIcon('stamp__icon ayesha-mixer--stamp')
  );
  out = out.replace(
    /<svg\b[^>]*>(?:(?!<\/svg>)[\s\S])*?id="tp(?:6|10)-clip_1"(?:(?!<\/svg>)[\s\S])*?<\/svg>/g,
    buildStandMixerIcon('marquee__icon ayesha-mixer--marquee')
  );
  out = out.replace(
    /<svg\b[^>]*>(?:(?!<\/svg>)[\s\S])*?id="tp24-clip_1"(?:(?!<\/svg>)[\s\S])*?<\/svg>/,
    buildStandMixerIcon('ayesha-mixer--footer')
  );

  // Replace legacy beer & wine SVG icons in marquee & visit bubbles with halal café & pastry icons
  out = out.replace(
    /<svg\b[^>]*>(?:(?!<\/svg>)[\s\S])*?id="tp(?:8|12)-clip_1"(?:(?!<\/svg>)[\s\S])*?<\/svg>/g,
    HALAL_COFFEE_ICON
  );
  out = out.replace(
    /<svg\b[^>]*>(?:(?!<\/svg>)[\s\S])*?id="tp(?:9|13)-clip_1"(?:(?!<\/svg>)[\s\S])*?<\/svg>/g,
    HALAL_JUICE_ICON
  );
  out = out.replace(
    /<svg\b[^>]*>(?:(?!<\/svg>)[\s\S])*?id="tp20-clip_1"(?:(?!<\/svg>)[\s\S])*?<\/svg>/g,
    HALAL_PASTRY_BUBBLE_ICON
  );

  out = out.replace(
    /src="[^"]*\/img\/illu\/cazuela\.svg"/g,
    'src="/assets/img/illu/ayesha-dish.svg"'
  );
  out = out.replace(
    /src="[^"]*\/img\/illu\/pinchos-2\.webp"/g,
    'src="/assets/img/illu/ayesha-hero-fallback.svg"'
  );
  out = out.replace(
    /src="[^"]*\/img\/illu\/pinchos-1\.webp"/g,
    'src="/assets/img/illu/ayesha-build-fallback.svg"'
  );
  out = out.replace(
    /src="[^"]*\/img\/mains\/biere-creme\.svg"/g,
    'src="/assets/img/mains/spiced-chai-creme.svg"'
  );
  out = out.replace(
    /src="[^"]*\/img\/mains\/vin-creme\.svg"/g,
    'src="/assets/img/mains/iced-latte-creme.svg"'
  );

  // 15. Final safety sweep for any remaining legacy brand mentions & hex colors
  //     (Note: #fff is intentionally preserved for <mask id="amigos-brush">)
  const fallbackSweep: Array<[string, string]> = [
    ['Tòpas by Topaze', 'Ayesha'],
    ['Bar Le Topaze', 'Ayesha Kitchen'],
    ['bar-topaze.ch', 'ayesha.co.ke'],
    ['TÒPAS', 'AYESHA'],
    ['Tòpas', 'Ayesha'],
    ['#efefe3', BRAND.cream],
    ['#EFEFE3', BRAND.cream],
    ['#b21236', BRAND.espresso],
    ['#B21236', BRAND.espresso],
  ];
  for (const [from, to] of fallbackSweep) {
    out = out.replaceAll(from, to);
  }

  return out;
}