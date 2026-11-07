/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        gray: { 500: '#a3a3a3' },
        dark: { 900: '#0b0e14', 800: '#11151d', 700: '#161b23', 600: '#1e242f', 500: '#272e3a' },
        accent: { DEFAULT: '#6366f1', light: '#818cf8', dark: '#4f46e5' },
        wifi: '#6366f1',
        bt: '#a855f7',
        open: '#10b981',
        secured: '#f59e0b',
      },
      fontFamily: {
        mono: ['"JetBrains Mono"', '"Fira Code"', 'Consolas', 'monospace'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
