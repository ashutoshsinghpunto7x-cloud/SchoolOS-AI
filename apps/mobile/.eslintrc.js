// The repo root has a flat eslint.config.mjs built for ESLint 9. This app
// pins ESLint 8 (eslint-config-expo 10), so `npm run lint` sets
// ESLINT_USE_FLAT_CONFIG=false to use this file instead of the root config.
module.exports = {
  root: true,
  extends: ['expo'],
  ignorePatterns: ['/dist/*', '/legacy-native/*', '/android/*', '/ios/*'],
};
