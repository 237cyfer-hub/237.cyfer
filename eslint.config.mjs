import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  globalIgnores([".next/**", "next-verify/**", "next-verify-*/**", "out/**", "build/**", "build-*/**", "node_modules/**", ".pnpm-store/**", ".pnpm-cache/**", ".git/**", "next-env.d.ts"]),
]);

export default eslintConfig;
