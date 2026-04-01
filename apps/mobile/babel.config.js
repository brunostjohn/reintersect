module.exports = (api) => {
  api.cache(true);
  return {
    presets: [
      ["babel-preset-expo", { jsxImportSource: "nativewind", unstable_transformImportMeta: true }],
      "nativewind/babel",
    ],
    plugins: [
      [
        "module-resolver",
        {
          alias: {
            "better-auth/react": "./node_modules/better-auth/dist/client/react/index.mjs",
            "better-auth/client/plugins":
              "./node_modules/better-auth/dist/client/plugins/index.mjs",
            "@better-auth/expo/client": "./node_modules/@better-auth/expo/dist/client.mjs",
            "@hookform/resolvers/effect-ts":
              "./node_modules/@hookform/resolvers/effect-ts/dist/effect-ts.mjs",
            "rivetkit/client":
              "../../node_modules/.pnpm/rivetkit@2.1.6_@hono+node-server@1.19.9_hono@4.11.4__@hono+node-ws@1.3.0_@hono+node-ser_9a3b6c3fca3d0d40efbe3763333a6b29/node_modules/rivetkit/dist/browser/client.js",
          },
        },
      ],
    ],
  };
};
