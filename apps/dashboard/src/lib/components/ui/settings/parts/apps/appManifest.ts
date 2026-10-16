import type { AppVersion } from "./types";
import { type ReintersectAppManifest, ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { Array, Option, Schema } from "effect";

export type AppManifestSummary = ReintersectAppManifest;

export const currentAppVersion = (versions: ReadonlyArray<AppVersion>) =>
  Array.findFirst(versions, ({ status }) => status === "Published").pipe(
    Option.orElse(() => Array.head(versions)),
  );

export const appManifestSummary = (version: AppVersion) =>
  Schema.decodeUnknownOption(ReintersectAppManifestSchema)(version.manifest);

export const missingRequiredEnv = (
  manifest: AppManifestSummary,
  configuredKeys: ReadonlySet<string>,
) => Array.filter(manifest.env, ({ key, required }) => required && !configuredKeys.has(key));
