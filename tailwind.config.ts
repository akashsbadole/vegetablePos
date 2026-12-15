import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', '"Noto Sans"', 'sans-serif'],
        display: ['"Red Hat Text"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        headline: ['"Red Hat Text"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        body: ['"Instrument Sans"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"Red Hat Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        brand: { 50: '#ecfdf5', 100: '#d1fae5', 500: '#10b981', 600: '#059669', 700: '#047857' },
        ink: '#0f172a',
        // Sabzi POS counter design tokens (light)
        primary: '#00652C',
        'on-primary': '#FFFFFF',
        'primary-container': '#15803D',
        'on-primary-container': '#D3FFD5',
        secondary: '#436648',
        'on-secondary': '#FFFFFF',
        'secondary-container': '#C4EDC6',
        'on-secondary-container': '#496D4D',
        tertiary: '#97344A',
        upi: '#4338CA',
        'on-upi': '#FFFFFF',
        'upi-container': '#EEF2FF',
        'on-upi-container': '#312E81',
        udhar: '#DC2626',
        'on-udhar': '#FFFFFF',
        'udhar-container': '#FEE2E2',
        'on-udhar-container': '#7F1D1D',
        'hold-container': '#FEF3C7',
        'on-hold-container': '#78350F',
        error: '#BA1A1A',
        'on-error': '#FFFFFF',
        'error-container': '#FFDAD6',
        'on-error-container': '#93000A',
        surface: '#F6FBF2',
        'on-surface': '#181D17',
        'surface-dim': '#D6DCD3',
        'surface-bright': '#F6FBF2',
        'surface-container-lowest': '#FFFFFF',
        'surface-container-low': '#F0F5EC',
        'surface-container': '#EAEFE6',
        'surface-container-high': '#E4EAE1',
        'surface-container-highest': '#DFE4DB',
        'on-surface-variant': '#3F493F',
        'surface-variant': '#DAE6D7',
        outline: '#6F7A6E',
        'outline-variant': '#BECABC',
        'inverse-surface': '#2C322C',
        'inverse-on-surface': '#EDF2E9',
      },
      boxShadow: { card: '0 1px 2px rgb(15 23 42 / 0.06), 0 4px 16px rgb(15 23 42 / 0.05)' },
    },
  },
  plugins: [
    // `short:` applies on landscape phones / any viewport shorter than 520px
    plugin(({ addVariant }) => addVariant('short', '@media (max-height: 520px)')),
  ],
};
export default config;
