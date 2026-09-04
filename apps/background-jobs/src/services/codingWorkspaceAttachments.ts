import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { Config, Effect, Schema } from "effect";
import { visibleText } from "./codingWorkspaceHelpers";
import { mountS3 } from "./codingWorkspaceMountS3";
import { SandboxStorageStageError, sandboxStorageAuthMode } from "./sandboxStorageAuth";

export const AGENT_ATTACHMENTS_MOUNT_PATH = "/mnt/reintersect-attachments";

export class CodingWorkspaceAttachmentMountError extends Schema.TaggedError<CodingWorkspaceAttachmentMountError>()(
  "CodingWorkspaceAttachmentMountError",
  { message: Schema.String },
) {}

export class CodingWorkspaceAttachments extends Effect.Service<CodingWorkspaceAttachments>()(
  "@reintersect/background-jobs/CodingWorkspaceAttachments",
  {
    effect: Effect.gen(function* () {
      const config = yield* Config.all({
        endpoint: Config.string("AGENT_ATTACHMENTS_R2_ENDPOINT").pipe(Config.withDefault("")),
        bucket: Config.string("AGENT_ATTACHMENTS_R2_BUCKET_NAME").pipe(Config.withDefault("")),
        accessKeyId: Config.string("AGENT_ATTACHMENTS_R2_READ_ACCESS_KEY_ID").pipe(
          Config.withDefault(""),
        ),
        secretAccessKey: Config.string("AGENT_ATTACHMENTS_R2_READ_SECRET_ACCESS_KEY").pipe(
          Config.withDefault(""),
        ),
        appEnv: Config.string("APP_ENV").pipe(Config.withDefault("development")),
        appStage: Config.string("APP_STAGE").pipe(Config.withDefault("unknown")),
        proxyUrl: Config.string("CODING_SANDBOX_STORAGE_PROXY_URL").pipe(Config.withDefault("")),
      });
      const authMode = yield* Effect.try({
        try: () => sandboxStorageAuthMode(config.appStage, config.appEnv, config.proxyUrl),
        catch: () => new SandboxStorageStageError({ stage: config.appStage }),
      });
      const enabled =
        authMode !== "disabled" &&
        config.endpoint !== "" &&
        config.bucket !== "" &&
        (authMode === "proxy" || (config.accessKeyId !== "" && config.secretAccessKey !== ""));

      const mount = Effect.fn("codingWorkspaceAttachments.mount")(function* (options: {
        readonly conversationId: string;
        readonly organizationId: string;
        readonly sandbox: VercelSandboxInstance;
      }) {
        if (!enabled) return;

        const prefix = `${options.organizationId}/${options.conversationId}/`;
        yield* mountS3({
          args: ["--read-only"],
          bucket: config.bucket,
          endpoint: config.endpoint,
          environment:
            authMode === "direct"
              ? {
                  AWS_ACCESS_KEY_ID: config.accessKeyId,
                  AWS_SECRET_ACCESS_KEY: config.secretAccessKey,
                  AWS_REGION: "auto",
                }
              : undefined,
          mountPath: AGENT_ATTACHMENTS_MOUNT_PATH,
          prefix,
          sandbox: options.sandbox,
          unsigned: authMode === "proxy",
        }).pipe(
          Effect.mapError((error) => {
            const detail = visibleText(error.output, [
              config.accessKeyId,
              config.secretAccessKey,
            ]).slice(-4000);

            return new CodingWorkspaceAttachmentMountError({
              message:
                detail === ""
                  ? "Attachment storage could not be mounted."
                  : `Attachment storage could not be mounted: ${detail}`,
            });
          }),
        );
      });

      return { mount };
    }),
  },
) {}
