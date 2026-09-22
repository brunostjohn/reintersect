import manifest from "@reintersect/sandbox-image/manifest.json" with { type: "json" };
import { Config, Schema } from "effect";

export const CODING_SANDBOX_IMAGE = Config.string("CODING_SANDBOX_IMAGE");

export const IMAGE_MANIFEST_PATH = "/etc/reintersect/image.json";
export const BOOT_SCRIPT_PATH = "/opt/reintersect/boot.sh";

export const SandboxImageManifest = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  tools: Schema.Struct({
    node: Schema.String,
    pnpm: Schema.String,
    bun: Schema.String,
    uv: Schema.String,
    python: Schema.String,
  }),
  fonts: Schema.Array(Schema.String),
  caddyPath: Schema.String,
  runtime: Schema.Struct({
    previewCaddyfile: Schema.String,
    browserDaemon: Schema.optional(Schema.String),
    browserClient: Schema.optional(Schema.String),
  }),
  playwright: Schema.Struct({
    version: Schema.String,
    browsersPath: Schema.String,
    packagePath: Schema.String,
    launchArgs: Schema.Array(Schema.String),
  }),
  cdp: Schema.optional(Schema.Struct({ version: Schema.String, packagePath: Schema.String })),
});

export type SandboxImageManifest = Schema.Schema.Type<typeof SandboxImageManifest>;

export const SANDBOX_IMAGE_MANIFEST = Schema.decodeUnknownSync(SandboxImageManifest)(manifest);

export const decodeImageManifest = Schema.decodeOption(
  Schema.compose(Schema.StringFromBase64, Schema.parseJson(SandboxImageManifest)),
);
