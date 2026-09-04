import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { Config, Effect, Schema } from "effect";
import { shellQuote, visibleText } from "./codingWorkspaceHelpers";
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
      });
      const authMode = yield* Effect.try({
        try: () => sandboxStorageAuthMode(config.appStage, config.appEnv),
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
        const authentication = authMode === "proxy" ? "--no-sign-request" : "";
        const command = [
          "if ! command -v mount-s3 >/dev/null 2>&1; then",
          "curl --fail --location --output /tmp/mount-s3.deb https://s3.amazonaws.com/mountpoint-s3-release/latest/x86_64/mount-s3.deb",
          "sudo apt-get update",
          "sudo apt-get install -y /tmp/mount-s3.deb",
          "fi",
          `mkdir -p -- ${shellQuote(AGENT_ATTACHMENTS_MOUNT_PATH)}`,
          `if ! mountpoint -q -- ${shellQuote(AGENT_ATTACHMENTS_MOUNT_PATH)}; then`,
          `nohup mount-s3 ${shellQuote(config.bucket)} ${shellQuote(AGENT_ATTACHMENTS_MOUNT_PATH)} --prefix ${shellQuote(prefix)} --endpoint-url ${shellQuote(config.endpoint)} ${authentication} --force-path-style --read-only >/tmp/reintersect-attachments-mount.log 2>&1 &`,
          "for attempt in $(seq 1 30); do",
          `mountpoint -q -- ${shellQuote(AGENT_ATTACHMENTS_MOUNT_PATH)} && break`,
          "sleep 1",
          "done",
          `if ! mountpoint -q -- ${shellQuote(AGENT_ATTACHMENTS_MOUNT_PATH)}; then`,
          "tail --bytes=4000 /tmp/reintersect-attachments-mount.log >&2 || true",
          "exit 1",
          "fi",
          "fi",
        ].join("\n");
        const result = yield* options.sandbox
          .executeCommand({
            command,
            environment:
              authMode === "direct"
                ? {
                    AWS_ACCESS_KEY_ID: config.accessKeyId,
                    AWS_SECRET_ACCESS_KEY: config.secretAccessKey,
                    AWS_REGION: "auto",
                  }
                : undefined,
          })
          .pipe(
            Effect.mapError(
              () =>
                new CodingWorkspaceAttachmentMountError({
                  message: "Attachment storage could not be mounted.",
                }),
            ),
          );
        if (result.exitCode !== 0) {
          const detail = visibleText(result.stderr, [
            config.accessKeyId,
            config.secretAccessKey,
          ]).slice(-4000);

          return yield* new CodingWorkspaceAttachmentMountError({
            message:
              detail === ""
                ? "Attachment storage could not be mounted."
                : `Attachment storage could not be mounted: ${detail}`,
          });
        }
      });

      return { mount };
    }),
  },
) {}
