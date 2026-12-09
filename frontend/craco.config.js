// craco.config.js: Create React App overrides.
const path = require("path");

module.exports = {
  eslint: {
    configure: {
      extends: ["plugin:react-hooks/recommended"],
      rules: {
        "react-hooks/rules-of-hooks": "error",
        "react-hooks/exhaustive-deps": "warn",
      },
    },
  },
  webpack: {
    // Lets source files import from "@/..." (mirrors jsconfig.json).
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
    configure: (webpackConfig) => ({
      ...webpackConfig,
      // Fewer watched directories for the dev server.
      watchOptions: {
        ...webpackConfig.watchOptions,
        ignored: ["**/node_modules/**", "**/.git/**", "**/build/**", "**/dist/**", "**/coverage/**", "**/public/**"],
      },
    }),
  },
};
