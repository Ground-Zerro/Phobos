import type { Config } from 'tailwindcss';
import tailwindForms from '@tailwindcss/forms';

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
        canvas: 'var(--bg-canvas)',
        surface: {
          1: 'var(--bg-1)',
          2: 'var(--bg-2)',
          3: 'var(--bg-3)',
          inset: 'var(--bg-inset)',
        },
        ink: {
          1: 'var(--text-1)',
          2: 'var(--text-2)',
          3: 'var(--text-3)',
          4: 'var(--text-4)',
        },
        line: {
          DEFAULT: 'var(--border)',
          strong: 'var(--border-strong)',
          card: 'var(--card-border)',
        },
        accent: {
          DEFAULT: 'var(--accent)',
          hover: 'var(--accent-hover)',
          ink: 'var(--accent-ink)',
          soft: 'var(--accent-soft)',
          line: 'var(--accent-line)',
          on: 'var(--on-accent)',
        },
        success: {
          DEFAULT: 'var(--success)',
          ink: 'var(--success-ink)',
          soft: 'var(--success-soft)',
          line: 'var(--success-line)',
        },
        info: {
          DEFAULT: 'var(--info)',
          ink: 'var(--info-ink)',
          soft: 'var(--info-soft)',
          line: 'var(--info-line)',
        },
        warn: {
          DEFAULT: 'var(--warn)',
          ink: 'var(--warn-ink)',
          soft: 'var(--warn-soft)',
          line: 'var(--warn-line)',
        },
        danger: {
          DEFAULT: 'var(--danger)',
          hover: 'var(--danger-hover)',
          ink: 'var(--danger-ink)',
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
