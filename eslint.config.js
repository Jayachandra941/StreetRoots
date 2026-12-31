const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: [
      'dist/**',
      '.expo/**',
      'expo-env.d.ts',
      '.e2e-auth/**',
      'playwright-report/**',
      'test-results/**',
      'tests/e2e/screenshots/**',
      'supabase/functions/**',
    ],
  },
]);
