import { Schema } from "effect";

export type SandboxStorageAuthMode = "direct" | "proxy" | "disabled";

export class SandboxStorageStageError extends Schema.TaggedError<SandboxStorageStageError>()(
  "SandboxStorageStageError",
  { stage: Schema.String },
) {}

export const sandboxStorageAuthMode = (
  appStage: string,
  appEnv: string,
  proxyUrl = "",
): SandboxStorageAuthMode => {
  if (appEnv === "development") {
    if (appStage !== "local-dev" && appStage !== "dev") return "disabled";

    return proxyUrl === "" ? "direct" : "proxy";
  }
  if (appEnv !== "production") return "disabled";
  if (appStage === "dev" || appStage === "staging" || appStage === "production") return "proxy";

  throw new SandboxStorageStageError({ stage: appStage });
};
