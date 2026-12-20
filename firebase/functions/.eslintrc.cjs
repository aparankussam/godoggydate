// The `lint` script in package.json had no config to run with.
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  env: { node: true, es2022: true },
  ignorePatterns: ['lib/', 'node_modules/', '.eslintrc.cjs'],
  rules: {
    // `_` marks a value dropped on purpose (destructuring a field out).
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
    // index.ts loads some modules lazily with require() to keep cold starts short.
    '@typescript-eslint/no-var-requires': 'off',
  },
  overrides: [
    // Lists combining marks and variation selectors on purpose, to strip them.
    { files: ['src/contentFilter.ts'], rules: { 'no-misleading-character-class': 'off' } },
  ],
};
