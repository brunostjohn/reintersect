const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { transformSync, version: babelVersion } = require("@babel/core");

const TRANSFORMER_SOURCE = readFileSync(__filename, "utf8");

const PLUGINS = [
  "@babel/plugin-transform-export-namespace-from",
  "@babel/plugin-transform-modules-commonjs",
];

const PLUGIN_VERSIONS = PLUGINS.map(
  (plugin) => `${plugin}@${require(`${plugin}/package.json`).version}`,
).join(",");

const TRANSFORM_OPTIONS = {
  babelrc: false,
  configFile: false,
  compact: true,
  plugins: PLUGINS.map((plugin) => require.resolve(plugin)),
};

module.exports = {
  getCacheKey(sourceText, sourcePath, options) {
    return createHash("sha1")
      .update(babelVersion)
      .update(PLUGIN_VERSIONS)
      .update(TRANSFORMER_SOURCE)
      .update(options.configString)
      .update(String(options.instrument))
      .update(sourcePath)
      .update(sourceText)
      .digest("hex");
  },
  process(sourceText, sourcePath) {
    const result = transformSync(sourceText, { ...TRANSFORM_OPTIONS, filename: sourcePath });

    return { code: result?.code ?? "" };
  },
};
