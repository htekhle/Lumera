/**
 * Lumera Design System — Tailwind configuration.
 *
 * Colours are driven by CSS custom properties (see src/styles/index.css) so a
 * single token set serves both colour schemes. Tailwind classes therefore stay
 * semantic (`bg-surface`, `text-muted`) rather than literal (`bg-white`), which
 * is what keeps the dark theme honest.
 */

/** Builds a Tailwind colour entry backed by a CSS variable holding an RGB triplet. */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: token('canvas'),
        surface: token('surface'),
        'surface-raised': token('surface-raised'),
        'surface-sunken': token('surface-sunken'),
        hairline: token('hairline'),
        ink: token('ink'),
        muted: token('muted'),
        faint: token('faint'),
        brand: {
          50: token('brand-50'),
          100: token('brand-100'),
          200: token('brand-200'),
          300: token('brand-300'),
          400: token('brand-400'),
          500: token('brand-500'),
          600: token('brand-600'),
          700: token('brand-700'),
          800: token('brand-800'),
          900: token('brand-900'),
          DEFAULT: token('brand-500'),
        },
        positive: token('positive'),
        caution: token('caution'),
        critical: token('critical'),
        info: token('info'),
        accent: token('accent'),
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          '"Inter var"',
          'Inter',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          'sans-serif',
        ],
        display: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"Inter var"',
          'Inter',
          '"Segoe UI"',
          'sans-serif',
        ],
        mono: ['"SF Mono"', '"JetBrains Mono"', 'ui-monospace', 'Menlo', 'Consolas', 'monospace'],
      },
      fontSize: {
        // A restrained type ramp on a 4pt rhythm — Apple-ish tight tracking at
        // display sizes, comfortable tracking at body sizes.
        '2xs': ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.01em' }],
        xs: ['0.75rem', { lineHeight: '1.125rem', letterSpacing: '0.005em' }],
        sm: ['0.8125rem', { lineHeight: '1.25rem' }],
        base: ['0.9375rem', { lineHeight: '1.5rem' }],
        lg: ['1.0625rem', { lineHeight: '1.625rem', letterSpacing: '-0.005em' }],
        xl: ['1.3125rem', { lineHeight: '1.875rem', letterSpacing: '-0.01em' }],
        '2xl': ['1.625rem', { lineHeight: '2.125rem', letterSpacing: '-0.018em' }],
        '3xl': ['2.0625rem', { lineHeight: '2.5rem', letterSpacing: '-0.022em' }],
        '4xl': ['2.625rem', { lineHeight: '3rem', letterSpacing: '-0.026em' }],
        '5xl': ['3.25rem', { lineHeight: '3.5rem', letterSpacing: '-0.03em' }],
      },
      borderRadius: {
        xs: '0.25rem',
        sm: '0.375rem',
        DEFAULT: '0.5rem',
        md: '0.625rem',
        lg: '0.875rem',
        xl: '1.125rem',
        '2xl': '1.5rem',
        '3xl': '1.875rem',
      },
      boxShadow: {
        // Layered, low-opacity shadows read as depth rather than as a drop shadow.
        xs: '0 1px 2px -1px rgb(var(--shadow) / 0.10)',
        sm: '0 1px 2px -1px rgb(var(--shadow) / 0.10), 0 2px 6px -2px rgb(var(--shadow) / 0.08)',
        md: '0 2px 4px -2px rgb(var(--shadow) / 0.10), 0 6px 16px -4px rgb(var(--shadow) / 0.12)',
        lg: '0 4px 8px -4px rgb(var(--shadow) / 0.10), 0 16px 32px -8px rgb(var(--shadow) / 0.16)',
        xl: '0 8px 16px -8px rgb(var(--shadow) / 0.12), 0 32px 64px -16px rgb(var(--shadow) / 0.22)',
        glow: '0 0 0 1px rgb(var(--brand-500) / 0.28), 0 6px 24px -6px rgb(var(--brand-500) / 0.42)',
      },
      transitionTimingFunction: {
        // Apple's standard ease — quick to leave, gentle to settle.
        standard: 'cubic-bezier(0.32, 0.72, 0, 1)',
        smooth: 'cubic-bezier(0.4, 0, 0.2, 1)',
      },
      keyframes: {
        'fade-rise': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'none' },
        },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'scale-in': {
          from: { opacity: '0', transform: 'scale(0.97)' },
          to: { opacity: '1', transform: 'none' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fade-rise': 'fade-rise 0.32s cubic-bezier(0.32, 0.72, 0, 1) both',
        'fade-in': 'fade-in 0.2s ease-out both',
        'scale-in': 'scale-in 0.18s cubic-bezier(0.32, 0.72, 0, 1) both',
        shimmer: 'shimmer 1.6s infinite',
      },
    },
  },
  plugins: [],
};
