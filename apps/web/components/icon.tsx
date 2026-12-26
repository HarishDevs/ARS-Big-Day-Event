/** Line pictures for the admin menu, drawn on a 24 by 24 grid. */
const PATHS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C9 7 7 6 7 4.500S11 3 12 7c1-4 5-4 5-2.500S15 7 12 7',
  stock: 'M4 20V8l8-4 8 4v12M8 20v-8h8v8M8 16h8',
  report: 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6',
  campaign: 'M4 10v4h3l8 5V5l-8 5zM18 9.500a4 4 0 010 5',
  wheel: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v18M3 12h18M5.600 5.600l12.800 12.800M18.400 5.600L5.600 18.400',
  dealer: 'M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-6h4v6',
  brand: 'M12 3a9 9 0 100 18c2 0 2-1.500 1.500-2.500-.6-1.500.3-3 2-3H18a3 3 0 003-3c0-5-4-9.500-9-9.500zM7.500 12h.01M10 7.500h.01M15 7.500h.01',
  cloud: 'M7 18a4 4 0 01-.5-8 6 6 0 0111.300 1.200A3.500 3.500 0 0117.500 18z',
  users: 'M9 11a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM3 20c0-4 2.500-6 6-6s6 2 6 6M16 4.500a3.500 3.500 0 010 6M18 14.500c2 .8 3 2.700 3 5.500',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 100 4 2 2 0 000-4zM9 15a2 2 0 100 4 2 2 0 000-4z',
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ name }: { name: IconName }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;
