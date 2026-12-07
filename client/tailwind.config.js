/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: {
          50:  '#EBF0F8',
          100: '#D6E0F0',
          200: '#ADC2E1',
          300: '#85A3D2',
          400: '#5C85C3',
          500: '#3D6AAB',
          600: '#1E3A5F',  // Deep navy blue — brand primary
          700: '#182E4C',
          800: '#122239',
          900: '#0B1626',
          950: '#070E18',
        },
        accent: {
          50:  '#FFF7ED',
          100: '#FFEDD5',
          200: '#FED7AA',
          300: '#FDBA74',
          400: '#FB923C',
          500: '#F59E0B',  // Amber — energy, alerts
          600: '#D97706',
          700: '#B45309',
          800: '#92400E',
          900: '#78350F',
        },
        surface: {
          50:  'rgba(var(--color-surface-50-rgb), <alpha-value>)',
          100: 'rgba(var(--color-surface-100-rgb), <alpha-value>)',
          200: 'rgba(var(--color-surface-200-rgb), <alpha-value>)',
          300: 'rgba(var(--color-surface-300-rgb), <alpha-value>)',
          400: 'rgba(var(--color-surface-400-rgb), <alpha-value>)',
          500: 'rgba(var(--color-surface-500-rgb), <alpha-value>)',
          600: 'rgba(var(--color-surface-600-rgb), <alpha-value>)',
          700: 'rgba(var(--color-surface-700-rgb), <alpha-value>)',
          800: 'rgba(var(--color-surface-800-rgb), <alpha-value>)',
          900: 'rgba(var(--color-surface-900-rgb), <alpha-value>)',
          950: 'rgba(var(--color-surface-950-rgb), <alpha-value>)',
        },
        brand: {
          DEFAULT: '#1E3A5F',
          dark: '#182E4C',
          light: '#3D6AAB',
          glow: 'rgba(30, 58, 95, 0.35)',
        },
      },
      fontFamily: {
        heading: ['Outfit', 'Inter', 'sans-serif'],
        body: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      spacing: {
        'sidebar': '260px',
        'sidebar-collapsed': '70px',
      },
      borderRadius: {
        'xl': '16px',
        '2xl': '24px',
      },
      boxShadow: {
        'glow': '0 0 20px rgba(30, 58, 95, 0.3)',
        'glow-amber': '0 0 20px rgba(245, 158, 11, 0.3)',
      },
      animation: {
        'spin-slow': 'spin 2s linear infinite',
        'pulse-soft': 'pulse 3s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
