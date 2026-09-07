import { Schema } from "effect";

export class SandboxStorageStageError extends Schema.TaggedError<SandboxStorageStageError>()(
  "SandboxStorageStageError",
  { stage: Schema.String },
) {}

export const sandboxStorageAuthMode = (appStage: string, appEnv: string) => {
  if (appEnv === "development") {
    return appStage === "local-dev" || appStage === "dev" ? "direct" : "disabled";
  }
  if (appEnv !== "production") return "disabled";
  if (appStage === "dev" || appStage === "staging" || appStage === "production") return "direct";

  throw new SandboxStorageStageError({ stage: appStage });
};
