import type { HarnessV1Bootstrap } from "@ai-sdk/harness";
import type { HarnessKind } from "./types";
import { Schema } from "effect";
import claudeCodeRecipe from "#ai/harness/claudeCodeBootstrap.json" with { type: "json" };
import codexRecipe from "#ai/harness/codexBootstrap.json" with { type: "json" };

const HarnessBootstrapRecipe = Schema.Struct({
  harnessId: Schema.String,
  bootstrapDir: Schema.String,
  files: Schema.Array(Schema.Struct({ path: Schema.String, content: Schema.String })),
  commands: Schema.Array(Schema.Struct({ command: Schema.String })),
});

export const harnessBootstraps = {
  claudeCode: Schema.decodeUnknownSync(HarnessBootstrapRecipe)(claudeCodeRecipe, {
    onExcessProperty: "error",
  }),
  codex: Schema.decodeUnknownSync(HarnessBootstrapRecipe)(codexRecipe, {
    onExcessProperty: "error",
  }),
} satisfies Record<HarnessKind, HarnessV1Bootstrap>;
