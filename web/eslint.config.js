import vueI18n from "@intlify/eslint-plugin-vue-i18n";
import {
  defineConfigWithVueTs,
  vueTsConfigs,
} from "@vue/eslint-config-typescript";
import skipFormatting from "eslint-config-prettier/flat";
import pluginVue from "eslint-plugin-vue";

export default defineConfigWithVueTs(
  { ignores: ["dist/**", "playwright-report/**", "test-results/**"] },
  pluginVue.configs["flat/recommended"],
  vueTsConfigs.strict,
  vueI18n.configs.recommended,
  {
    settings: {
      "vue-i18n": {
        localeDir: "./src/locales/*.json",
        messageSyntaxVersion: "^11.0.0",
      },
    },
    rules: {
      "@intlify/vue-i18n/no-raw-text": "error",
      "@intlify/vue-i18n/no-missing-keys": "error",
      "@typescript-eslint/array-type": ["error", { default: "generic" }],
      "@typescript-eslint/consistent-type-definitions": ["error", "type"],
      "func-style": ["error", "expression"],
      "no-restricted-globals": [
        "error",
        {
          name: "Date",
          message: "Use Temporal for instants, Intl to show a date.",
        },
      ],
    },
  },
  skipFormatting,
);
