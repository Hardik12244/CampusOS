import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * Shared ESLint flat config for Node.js TypeScript packages.
 * @param {{ tsconfigRootDir?: string; ignores?: string[] }} [options]
 */
export function createNodeConfig(options = {}) {
  const { tsconfigRootDir, ignores = [] } = options;

  return tseslint.config(
    {
      ignores: ["dist/**", "node_modules/**", "src/generated/**", "eslint.config.mjs", ...ignores],
    },
    js.configs.recommended,
    ...tseslint.configs.recommendedTypeChecked,
    {
      languageOptions: {
        globals: {
          ...globals.node,
        },
        parserOptions: {
          projectService: true,
          ...(tsconfigRootDir ? { tsconfigRootDir } : {}),
        },
      },
      rules: {
        "@typescript-eslint/no-unused-vars": [
          "error",
          {
            argsIgnorePattern: "^_",
            varsIgnorePattern: "^_",
            caughtErrorsIgnorePattern: "^_",
          },
        ],
        "@typescript-eslint/consistent-type-imports": [
          "error",
          { prefer: "type-imports", fixStyle: "inline-type-imports" },
        ],
        "@typescript-eslint/no-explicit-any": "error",
      },
    },
    eslintConfigPrettier,
  );
}
