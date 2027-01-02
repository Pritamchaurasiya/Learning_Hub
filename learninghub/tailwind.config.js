/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Unified semantic tokens consumed across updates, credentials, and modals
        background: 'var(--lh-bg)',
        foreground: 'var(--lh-fg)',
        card: 'var(--lh-card)',
        border: 'var(--lh-border)',
        muted: {
          DEFAULT: 'var(--lh-muted-bg)',
          foreground: 'var(--lh-muted-fg)',
        },
        // Unified editorial indigo palette anchored to #5543db
        primary: {
          50: '#f3f2ff',
          100: '#e8e6ff',
          200: '#d4d0fe',
          300: '#b4b2ff',
          400: '#8578f2',
          500: '#6554e6',
          600: '#5543db',
          700: '#4535bc',
          800: '#382c98',
          900: '#2e2579',
          950: '#181934',
        },
        accent: {
          400: '#fb7185',
          500: '#f43f5e',
          600: '#e11d48',
        },
        surface: {
          light: '#ffffff',
          dark: '#0c1426',
          glass: 'rgba(255, 255, 255, 0.78)',
          glassDark: 'rgba(12, 20, 38, 0.78)',
        },
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgba(15, 23, 42, 0.05)',
      },
      fontFamily: {
        sans: ['"DM Sans"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
        cursive: ['"DM Sans"', 'system-ui', 'sans-serif'],
      },
      animation: {
        'fade-in': 'fadeIn 0.35s ease-out',
        'fade-in-up': 'fadeInUp 0.4s cubic-bezier(0.22, 1, 0.36, 1)',
        'slide-in': 'slideIn 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
        'slide-up': 'slideUp 0.32s cubic-bezier(0.22, 1, 0.36, 1)',
        'scale-in': 'scaleIn 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
        shimmer: 'shimmer 2s infinite linear',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translate3d(0, 12px, 0)' },
          '100%': { opacity: '1', transform: 'translate3d(0, 0, 0)' },
        },
        slideIn: {
          '0%': { transform: 'translate3d(-20px, 0, 0)', opacity: '0' },
          '100%': { transform: 'translate3d(0, 0, 0)', opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translate3d(0, 16px, 0)', opacity: '0' },
          '100%': { transform: 'translate3d(0, 0, 0)', opacity: '1' },
        },
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(200%)' },
        },
        scaleIn: {
          '0%': { transform: 'scale(0.95)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
      },
      backdropBlur: {
        xs: '2px',
      },
      spacing: {
        4.5: '1.125rem',
      },
      screens: {
        '3xl': '1920px',
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
}
