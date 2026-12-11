import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // Fixtures break rules on purpose.
  { ignores: ['dist/', 'reports/', '.stryker-tmp/', 'node_modules/', 'test/fixtures/'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      // The public API takes call functions whose argument types come from generators.
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
);
