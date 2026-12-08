export const UI_CHART_PROPS = {
  line: { strokeWidth: 2 },
  area: { strokeWidth: 1.5 },
  bar: { strokeWidth: 0 },
} as const;

export const CHART_COLORS = {
  rx: { light: '#4976d2', dark: '#278ef5' },
  tx: { light: '#2e9e52', dark: '#27b36f' },
  gradient: {
    light: ['rgba(73,118,210,0.02)', 'rgba(46,158,82,0.02)'],
    dark: ['rgba(39,142,245,0.02)', 'rgba(39,179,111,0.02)'],
  },
};
