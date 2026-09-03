import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Page intermédiaire du PDF de formation, produite par `npm run guide:pdf`.
    "public/*.html",
  ]),
  {
    rules: {
      // Le préfixe souligné est la convention du projet pour « lu, mais
      // volontairement écarté » — notamment `const { isActive: _isActive,
      // ...user } = session.user`, qui retire un champ avant de renvoyer
      // l'objet. Sans cette exception, la convention se signale elle-même
      // comme une erreur.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
    },
  },
]);

export default eslintConfig;
