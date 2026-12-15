export const ASSET_BASE =
  process.env.NEXT_PUBLIC_ASSET_BASE ??
  'https://bar-topas.ch/wp-content/themes/emg-topas/assets';

export const TOPAS_DATA = {
  themeUrl: 'https://bar-topas.ch/wp-content/themes/emg-topas',
  launch: '2026-10-14T18:30:00+02:00',
  hours: {
    3: ['18:30', '22:30'],
    4: ['18:30', '22:30'],
    5: ['17:00', '22:30'],
  },
  tz: 'Europe/Zurich',
  no3d: false,
  logo: '/assets/img/logo/seul-creme.svg',
} as const;