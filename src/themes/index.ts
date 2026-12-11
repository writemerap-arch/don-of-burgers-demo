import type { ThemeName, ThemeTokens } from '../types';

/**
 * Design packs. A client picks one with `theme:` and can override colours
 * with `themeOverrides:`. Add a new pack here to get a new look for every
 * future client.
 */
export const themes: Record<ThemeName, ThemeTokens> = {
  /** Loud street-food posters meets mafia noir. Dark, mustard, red stamps. */
  'mafia-street': {
    colors: {
      bg: '#14110e',
      bg2: '#1c1814',
      surface: '#241f19',
      ink: '#f6efe2',
      ink2: '#b5a993',
      primary: '#faac14',
      onPrimary: '#16120d',
      accent: '#db131e',
      highlight: '#ffe14d',
      line: 'rgba(246,239,226,.14)',
    },
    fonts: {
      display: "'Ultra', Georgia, serif",
      heading: "'Montserrat', system-ui, sans-serif",
      body: "'Montserrat', system-ui, sans-serif",
      mono: "'Special Elite', 'Courier New', monospace",
      headingWeight: 900,
    },
    radius: '4px',
    grain: 0.09,
    loadFonts: () =>
      Promise.all([
        import('@fontsource/ultra/400.css'),
        import('@fontsource/montserrat/500.css'),
        import('@fontsource/montserrat/700.css'),
        import('@fontsource/montserrat/900.css'),
        import('@fontsource/special-elite/400.css'),
      ]),
  },

  /** Quiet luxury: near-black, antique gold, high-contrast serif. */
  'fine-dining': {
    colors: {
      bg: '#0e0d0b',
      bg2: '#151310',
      surface: '#1b1814',
      ink: '#efe7d8',
      ink2: '#a39882',
      primary: '#c9a55c',
      onPrimary: '#0e0d0b',
      accent: '#8c2a22',
      highlight: '#e8d3a2',
      line: 'rgba(239,231,216,.12)',
    },
    fonts: {
      display: "'Cormorant Garamond', Georgia, serif",
      heading: "'Cormorant Garamond', Georgia, serif",
      body: "'Jost', system-ui, sans-serif",
      mono: "'Jost', system-ui, sans-serif",
      headingWeight: 600,
    },
    radius: '0px',
    grain: 0.05,
    loadFonts: () =>
      Promise.all([
        import('@fontsource/cormorant-garamond/500.css'),
        import('@fontsource/cormorant-garamond/600.css'),
        import('@fontsource/cormorant-garamond/500-italic.css'),
        import('@fontsource/jost/400.css'),
        import('@fontsource/jost/500.css'),
      ]),
  },

  /** Light, warm and friendly: cafés, bakeries, brunch spots. */
  'fresh-cafe': {
    colors: {
      bg: '#f4eee3',
      bg2: '#ebe3d4',
      surface: '#fffaf1',
      ink: '#1f2a22',
      ink2: '#5d6a5f',
      primary: '#2f6b4f',
      onPrimary: '#fffaf1',
      accent: '#e0703a',
      highlight: '#f2c14e',
      line: 'rgba(31,42,34,.14)',
    },
    fonts: {
      display: "'Fraunces', Georgia, serif",
      heading: "'Fraunces', Georgia, serif",
      body: "'Jost', system-ui, sans-serif",
      mono: "'Jost', system-ui, sans-serif",
      headingWeight: 700,
    },
    radius: '18px',
    grain: 0.04,
    loadFonts: () =>
      Promise.all([
        import('@fontsource/fraunces/600.css'),
        import('@fontsource/fraunces/700.css'),
        import('@fontsource/jost/400.css'),
        import('@fontsource/jost/500.css'),
      ]),
  },
};

export function applyTheme(name: ThemeName, overrides: Partial<ThemeTokens['colors']> = {}) {
  const t = themes[name];
  const c = { ...t.colors, ...overrides };
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(c)) root.setProperty(`--${k.replace(/[A-Z0-9]/g, (m) => '-' + m.toLowerCase())}`, v);
  root.setProperty('--font-display', t.fonts.display);
  root.setProperty('--font-heading', t.fonts.heading);
  root.setProperty('--font-body', t.fonts.body);
  root.setProperty('--font-mono', t.fonts.mono);
  root.setProperty('--heading-weight', String(t.fonts.headingWeight));
  root.setProperty('--radius', t.radius);
  root.setProperty('--grain', String(t.grain));
  document.documentElement.dataset.theme = name;
  return { tokens: t, colors: c };
}
