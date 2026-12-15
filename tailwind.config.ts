import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: { extend: {} },
  plugins: [
    // `short:` applies on landscape phones / any viewport shorter than 520px
    plugin(({ addVariant }) => addVariant('short', '@media (max-height: 520px)')),
  ],
};
export default config;
