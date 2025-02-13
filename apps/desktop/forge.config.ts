import { FusesPlugin } from "@electron-forge/plugin-fuses";
import { FuseV1Options, FuseVersion } from "@electron/fuses";
import type { ForgeConfig } from "@electron-forge/shared-types";
import { MakerSquirrel } from "@electron-forge/maker-squirrel";
import { MakerDMG } from "@electron-forge/maker-dmg";
import { MakerZIP } from "@electron-forge/maker-zip";
import { PublisherS3 } from "@electron-forge/publisher-s3";
import { AutoUnpackNativesPlugin } from "@electron-forge/plugin-auto-unpack-natives";
import { rm, rename } from "fs/promises";
import { join } from "path";

const config: ForgeConfig = {
  packagerConfig: {
    prune: false,
    asar: true,
    derefSymlinks: true,
    ignore: [
      // this is a bullshit fix and if we fail to find packages we know why
      /.*(@reintersect|@electron|@types|@infisical|infisical|eslint|prettier|tsx|electron-forge|electron-builder|electron-packager|\.eslintrc\.js|\.eslintignore|\.gitignore|\.git|\.infisical.json|\.prettierignore|forge\.config\.ts|README\.md|tsconfig\.json).*/,
    ],
  },
  makers: [
    new MakerSquirrel({
      authors: "Reintersect",
    }),
    new MakerDMG({}),
    new MakerZIP({}),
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
  ],
  publishers: [
    new PublisherS3({
      bucket: "reintersect-updates",
      // eslint-disable-next-line turbo/no-undeclared-env-vars
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      // eslint-disable-next-line turbo/no-undeclared-env-vars
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      public: true,
      keyResolver: (filename, platform, arch) => `${platform}/${arch}/${filename}`,
      // eslint-disable-next-line turbo/no-undeclared-env-vars
      endpoint: process.env.AWS_S3_ENDPOINT,
      s3ForcePathStyle: true,
    }),
  ],
  hooks: {
    packageAfterCopy: async (forgeConfig, buildPath, electronVersion, platform, arch) => {
      const packageJsonPath = join(buildPath, "package.json");
      await rm(packageJsonPath);

      const packageJsonProdPath = join(buildPath, "package.prod.json");
      await rename(packageJsonProdPath, packageJsonPath);
    },
  },
};

export default config;
