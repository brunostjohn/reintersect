/* eslint-disable @typescript-eslint/no-require-imports */

const { FusesPlugin } = require("@electron-forge/plugin-fuses");
const { FuseV1Options, FuseVersion } = require("@electron/fuses");
const { MakerSquirrel } = require("@electron-forge/maker-squirrel");
const { MakerDMG } = require("@electron-forge/maker-dmg");
const { MakerFlatpak } = require("@electron-forge/maker-flatpak");
const { PublisherS3 } = require("@electron-forge/publisher-s3");
const { VitePlugin } = require("@electron-forge/plugin-vite");
const { AutoUnpackNativesPlugin } = require("@electron-forge/plugin-auto-unpack-natives");
const { rm, cp, readFile, glob, writeFile } = require("fs/promises");
const { join, resolve } = require("path");

const UPDATE_BASE_URL = "https://hermes.cdn.reintersect.com";

const ignoreRegexpFromHell =
  /.*(@reintersect|@electron|@types|@infisical|infisical|eslint|prettier|tsx|electron-forge|electron-builder|electron-packager|\.eslintrc\.js|\.eslintignore|\.gitignore|\.git|\.infisical.json|\.prettierignore|forge\.config\.ts|README\.md|tsconfig\.json|turbo\.json|vite\.config\.ts|.*\.ts|\.vite-temp|vite|package\.prod\.json|forge\.config\.js|iconsets|appdmg|novu|egoist|zod).*/;

/** @type {import('@electron-forge/shared-types').ForgeConfig} */
const config = {
  packagerConfig: {
    icon: process.env.APP_RELEASE_TYPE === "prod" ? "icons/ProdIcon" : "icons/NonProdIcon",
    // we don't prune because this fuck ass piece of software
    // does not understand pnpm's node_modules
    prune: false,
    asar: true,
    // fix so it follows pnpm hardlinks
    derefSymlinks: true,
    ignore: [
      // this is a bullshit fix and if we fail to find packages we know why
      ignoreRegexpFromHell,
    ],
    protocols: [
      {
        name: "Reintersect",
        schemes: ["reintersect"],
      },
    ],
  },
  makers: [
    // WINDOWS
    new MakerSquirrel((arch) => ({
      authors: "Reintersect",
      remoteReleases: `${UPDATE_BASE_URL}/win32/${arch}`,
      description: "Reintersect",
    })),

    // MACOS
    new MakerDMG({
      background: "resources/appdmg.png",
      title: "Reintersect",
      icon:
        process.env.APP_RELEASE_TYPE === "prod" ? "icons/ProdIcon.icns" : "icons/NonProdIcon.icns",
      additionalDMGOptions: {
        "background-color": "#0c0c0c",
      },
    }),

    // LINUX
    new MakerFlatpak({
      options: {
        categories: ["Office"],
        mimeType: ["x-scheme-handler/reintersect"],
      },
    }),
  ],
  plugins: [
    new AutoUnpackNativesPlugin({}),
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
    new VitePlugin({
      build: [
        {
          entry: "src/index.js",
          config: "vite.config.ts",
        },
        {
          entry: "src/preload.js",
          config: "vite.config.ts",
        },
      ],
      renderer: [],
    }),
  ],
  publishers: [
    new PublisherS3({
      bucket: "reintersect-hermes-production",
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      public: true,
      keyResolver: (filename, platform, arch) => `${platform}/${arch}/${filename}`,
      region: process.env.AWS_REGION,
      omitAcl: true,
    }),
  ],
  hooks: {
    // clean up the final build, copy the dashboard build, and remove the src folder
    packageAfterCopy: async (_, buildPath) => {
      const dashboardBuildPath = resolve(__dirname, "..", "dashboard", "build");
      await cp(dashboardBuildPath, join(buildPath, "resources"), { recursive: true });

      await rm(join(buildPath, "src"), { recursive: true, force: true });

      await cp(join(__dirname, ".vite", "build"), join(buildPath, "dist"), { recursive: true });

      const maps = await glob(join(buildPath, "dist", "**/*.map"));

      for await (const map of maps) {
        await rm(map);
      }

      if (process.env.APP_RELEASE_TYPE === "prod") {
        await cp(
          join(buildPath, "icons", "ProdIcon.png"),
          join(buildPath, "resources", "Icon.png")
        );
        await cp(
          join(buildPath, "icons", "ProdIcon@2x.png"),
          join(buildPath, "resources", "Icon@2x.png")
        );
      } else {
        await cp(
          join(buildPath, "icons", "NonProdIcon.png"),
          join(buildPath, "resources", "Icon.png")
        );
        await cp(
          join(buildPath, "icons", "NonProdIcon@2x.png"),
          join(buildPath, "resources", "Icon@2x.png")
        );
      }

      await rm(join(buildPath, "icons"), { recursive: true, force: true });

      await rm(join(buildPath, "node_modules", "glob"), { recursive: true, force: true });
      await rm(join(buildPath, "node_modules", "electron"), { recursive: true, force: true });

      await rm(join(buildPath, "dist", "preload.js"));

      const indexHtmlPath = join(buildPath, "resources", "index.html");
      const indexHtml = await readFile(indexHtmlPath, "utf8");
      const updatedIndexHtml = indexHtml.replaceAll("/_app", "./_app");
      await writeFile(indexHtmlPath, updatedIndexHtml);
    },
    // replace the package.json with the prod one
    readPackageJson: async () => {
      const packageJsonPath = join(__dirname, "package.prod.json");
      const packageJson = await readFile(packageJsonPath, "utf8");
      return JSON.parse(packageJson);
    },
  },
};

module.exports = config;
