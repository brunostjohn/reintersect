import { Schema } from "effect";

export type SandboxStorageAuthMode = "direct" | "proxy" | "disabled";

export class SandboxStorageStageError extends Schema.TaggedError<SandboxStorageStageError>()(
  "SandboxStorageStageError",
  { stage: Schema.String },
) {}

export const sandboxStorageAuthMode = (
  appStage: string,
  appEnv: string,
): SandboxStorageAuthMode => {
  if (appStage === "local-dev" || appStage === "dev") return "direct";
  if (appStage === "staging" || appStage === "production") return "proxy";
  if (appEnv === "production") throw new SandboxStorageStageError({ stage: appStage });
  return "disabled";
};
