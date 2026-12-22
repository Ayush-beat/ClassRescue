/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: '#172B4D',
        royal: '#315EFB',
        'royal-hover': '#254EDB',
        canvas: '#F7F8FA',
        surface: '#FFFFFF',
        ink: '#202938',
        muted: '#667085',
        line: '#E5E7EB',
        success: '#16845B',
        'success-soft': '#ECFDF3',
        warning: '#D99120',
        'warning-soft': '#FEF6E7',
        danger: '#D64545',
        'danger-soft': '#FEF2F2',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(23, 43, 77, 0.04)',
        pop: '0 4px 12px -2px rgba(23, 43, 77, 0.08), 0 1px 3px 0 rgba(23, 43, 77, 0.04)',
      },
    },
  },
  plugins: [],
};
