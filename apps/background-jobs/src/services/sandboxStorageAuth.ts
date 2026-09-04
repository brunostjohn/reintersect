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
  if (appEnv === "development")
    return appStage === "local-dev" || appStage === "dev" ? "direct" : "disabled";
  if (appEnv !== "production") return "disabled";
  if (appStage === "dev" || appStage === "staging" || appStage === "production") return "proxy";

  throw new SandboxStorageStageError({ stage: appStage });
};
