import { readFileSync } from "node:fs";
import { env } from "node:process";
import { Schema } from "effect";

const ManifestSchema = Schema.parseJson(Schema.Struct({ version: Schema.String }));

const SDK_EFFECT_PACKAGES = [
  "effect",
  "@effect/platform",
  "@effect/platform-node",
  "@effect/vitest",
];

const versionAt = (file: string) =>
  Schema.decodeUnknownSync(ManifestSchema)(readFileSync(new URL(file, import.meta.url), "utf8"))
    .version;

export const BUILD_DEFINES = {
  __CREATE_REINTERSECT_VERSION__: JSON.stringify(versionAt("./package.json")),
  __REINTERSECT_SDK_VERSION__: JSON.stringify(
    env.REINTERSECT_SDK_VERSION ?? versionAt("./node_modules/@reintersect/sdk/package.json"),
  ),
  __REINTERSECT_SDK_EFFECT_VERSIONS__: JSON.stringify(
    Object.fromEntries(
      SDK_EFFECT_PACKAGES.map((name) => [
        name,
        versionAt(`./node_modules/@reintersect/sdk/node_modules/${name}/package.json`),
      ]),
    ),
  ),
};
