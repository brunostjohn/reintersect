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
            "better-auth/react": "../../node_modules/better-auth/dist/client/react/index.mjs",
            "better-auth/client/plugins":
              "../../node_modules/better-auth/dist/client/plugins/index.mjs",
            "@better-auth/expo/client": "../../node_modules/@better-auth/expo/dist/client.js",
            "@hookform/resolvers/effect-ts":
              "../../node_modules/@hookform/resolvers/effect-ts/dist/effect-ts.mjs",
            "rivetkit/client": "../../node_modules/rivetkit/dist/browser/client.js",
          },
        },
      ],
    ],
  };
};
