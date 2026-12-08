import type { Config } from 'tailwindcss';
import tailwindForms from '@tailwindcss/forms';

const withAlpha = (variable: string) => `rgb(var(${variable}) / <alpha-value>)`;

export default {
  darkMode: 'selector',
  content: [],
  theme: {
    screens: {
      xxs: '450px',
      xs: '576px',
      sm: '640px',
      md: '768px',
      lg: '1024px',
      xl: '1280px',
      '2xl': '1536px',
    },
    extend: {
      colors: {
        canvas: withAlpha('--bg-canvas-rgb'),
        surface: {
          1: withAlpha('--bg-1-rgb'),
          2: withAlpha('--bg-2-rgb'),
          3: withAlpha('--bg-3-rgb'),
          inset: withAlpha('--bg-inset-rgb'),
        },
        ink: {
          1: withAlpha('--text-1-rgb'),
          2: withAlpha('--text-2-rgb'),
          3: withAlpha('--text-3-rgb'),
          4: withAlpha('--text-4-rgb'),
        },
        line: {
          DEFAULT: withAlpha('--border-rgb'),
          strong: withAlpha('--border-strong-rgb'),
          card: withAlpha('--card-border-rgb'),
        },
        accent: {
          DEFAULT: withAlpha('--accent-rgb'),
          hover: withAlpha('--accent-hover-rgb'),
          ink: withAlpha('--accent-ink-rgb'),
          soft: 'var(--accent-soft)',
          line: 'var(--accent-line)',
          on: withAlpha('--on-accent-rgb'),
        },
        success: {
          DEFAULT: withAlpha('--success-rgb'),
          ink: withAlpha('--success-ink-rgb'),
          soft: 'var(--success-soft)',
          line: 'var(--success-line)',
        },
        info: {
          DEFAULT: withAlpha('--info-rgb'),
          ink: withAlpha('--info-ink-rgb'),
          soft: 'var(--info-soft)',
          line: 'var(--info-line)',
        },
        warn: {
          DEFAULT: withAlpha('--warn-rgb'),
          ink: withAlpha('--warn-ink-rgb'),
          soft: 'var(--warn-soft)',
          line: 'var(--warn-line)',
        },
        danger: {
          DEFAULT: withAlpha('--danger-rgb'),
          hover: withAlpha('--danger-hover-rgb'),
          ink: withAlpha('--danger-ink-rgb'),
          soft: 'var(--danger-soft)',
          line: 'var(--danger-line)',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
        mono: ['var(--font-mono)'],
      },
      borderRadius: {
        'hr-l': 'var(--r-l)',
        'hr-m': 'var(--r-m)',
        'hr-s': 'var(--r-s)',
        'hr-xs': 'var(--r-xs)',
      },
      boxShadow: {
        card: 'var(--card-shadow)',
        'card-active': 'var(--card-active-shadow)',
        popover: 'var(--popover-shadow)',
        'accent-glow': 'var(--accent-glow)',
        'focus-ring': 'var(--focus-ring)',
      },
    },
  },
  plugins: [tailwindForms],
} satisfies Config;
