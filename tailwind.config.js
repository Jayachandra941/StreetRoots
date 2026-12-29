const { colors, radius, spacing } = require('./src/theme/tokens.json');
const pixels = (values) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v + 'px']));

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: { colors, borderRadius: pixels(radius), spacing: pixels(spacing) },
  },
};
