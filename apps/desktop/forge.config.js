/* eslint-disable turbo/no-undeclared-env-vars */
import { FusesPlugin } from "@electron-forge/plugin-fuses";
import { FuseV1Options, FuseVersion } from "@electron/fuses";
import { MakerSquirrel } from "@electron-forge/maker-squirrel";
import { MakerDMG } from "@electron-forge/maker-dmg";
import { MakerFlatpak } from "@electron-forge/maker-flatpak";
import { PublisherS3 } from "@electron-forge/publisher-s3";
import { VitePlugin } from "@electron-forge/plugin-vite";
import { AutoUnpackNativesPlugin } from "@electron-forge/plugin-auto-unpack-natives";
import { rm, cp, readFile, glob, writeFile } from "fs/promises";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { UPDATE_BASE_URL } from "./src/constants.js";

// eslint-disable-next-line no-underscore-dangle
const __filename = fileURLToPath(import.meta.url);
// eslint-disable-next-line no-underscore-dangle
const __dirname = dirname(__filename);

const ignoreRegexpFromHell =
  /.*(@reintersect|@electron|@types|@infisical|infisical|eslint|prettier|tsx|electron-forge|electron-builder|electron-packager|\.eslintrc\.js|\.eslintignore|\.gitignore|\.git|\.infisical.json|\.prettierignore|forge\.config\.ts|README\.md|tsconfig\.json|turbo\.json|vite\.config\.ts|.*\.ts|\.vite-temp|vite|package\.prod\.json|forge\.config\.js|iconsets).*/;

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
  },
  makers: [
    // WINDOWS
    new MakerSquirrel((arch) => ({
      authors: "Reintersect",
      remoteReleases: `${UPDATE_BASE_URL}/win32/${arch}`,
      description: "Reintersect",
    })),

    // MACOS
    new MakerDMG({}),

    // LINUX
    new MakerFlatpak({
      options: {
        categories: ["Office"],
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

      // eslint-disable-next-line no-restricted-syntax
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

      await rm(join(buildPath, "dist", "index.cjs"));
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

export default config;
