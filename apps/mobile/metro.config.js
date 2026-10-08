const { join, resolve } = require("node:path");
const { FileStore } = require("metro-cache");
const { makeMetroConfig } = require("@rnx-kit/metro-config");
const { getSentryExpoConfig } = require("@sentry/react-native/metro");
const MetroSymlinksResolver = require("@rnx-kit/metro-resolver-symlinks");
const { withNativeWind } = require("nativewind/metro");

const projectDir = __dirname;
const workspaceRoot = resolve(projectDir, "../..");

const symlinksResolver = MetroSymlinksResolver();

const SINGLETON_PACKAGES = new Set([
  "@rn-primitives/portal",
  "@rocicorp/zero",
  "expo-image",
  "nativewind",
  "react",
  "react-dom",
  "react-native",
  "react-native-css-interop",
  "react-native-enriched-html",
  "react-native-gesture-handler",
  "react-native-reanimated",
  "react-native-safe-area-context",
  "react-native-svg",
  "react-native-worklets",
]);

const packageNameOf = (moduleName) => {
  if (moduleName.startsWith("@")) {
    return moduleName.split("/").slice(0, 2).join("/");
  }
  return moduleName.split("/")[0];
};

/** @type {import('expo/metro-config').MetroConfig} */
const expoConfig = getSentryExpoConfig(projectDir);

/** @type {import('expo/metro-config').MetroConfig} */
const moduleResolutionConfig = makeMetroConfig({
  ...expoConfig,
  resolver: {
    ...expoConfig.resolver,
    blockList: [
      ...(Array.isArray(expoConfig.resolver?.blockList)
        ? expoConfig.resolver.blockList
        : [expoConfig.resolver?.blockList]
      ).filter(Boolean),
      /apps\/mobile\/ios\/.*/,
      /apps\/mobile\/android\/.*/,
    ],
    unstable_enablePackageExports: true,
    extraNodeModules: {
      stream: require.resolve("readable-stream"),
    },
    resolveRequest: (context, moduleName, platform) => {
      if (SINGLETON_PACKAGES.has(packageNameOf(moduleName))) {
        return context.resolveRequest(
          { ...context, originModulePath: join(projectDir, "entry.js") },
          moduleName,
          platform,
        );
      }
      try {
        const res = symlinksResolver(context, moduleName, platform);

        if (res) {
          return res;
        }
      } catch {
        return context.resolveRequest(context, moduleName, platform);
      }
    },
  },
  watchFolders: [workspaceRoot, join(workspaceRoot, "apps", "mobile")],
  cacheStores: [
    new FileStore({
      root: join(projectDir, "node_modules", ".cache", "metro"),
    }),
  ],
});

module.exports = withNativeWind(moduleResolutionConfig, {
  input: require.resolve("@reintersect/ui-react-native/globals.css"),
  configPath: "./tailwind.config.js",
  inlineRem: 16,
});
