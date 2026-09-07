import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { randomUUID } from "node:crypto";
import { Config, Effect, Schema } from "effect";
import {
  ATTACHMENT_CREDENTIAL_DIRECTORY,
  ATTACHMENT_CREDENTIAL_PATH,
  ATTACHMENT_PROFILE,
  ATTACHMENT_PROFILE_PATH,
  mintAttachmentCredentials,
} from "./codingWorkspaceAttachmentCredentials";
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
      }).pipe(
        Config.map((values) => ({
          endpoint: values.endpoint.trim(),
          bucket: values.bucket.trim(),
          accessKeyId: values.accessKeyId.trim(),
          secretAccessKey: values.secretAccessKey.trim(),
          appEnv: values.appEnv.trim(),
          appStage: values.appStage.trim(),
        })),
      );
      const authMode = yield* Effect.try({
        try: () => sandboxStorageAuthMode(config.appStage, config.appEnv),
        catch: () => new SandboxStorageStageError({ stage: config.appStage }),
      });
      const enabled = authMode !== "disabled" && config.endpoint !== "" && config.bucket !== "";

      const mount = Effect.fn("codingWorkspaceAttachments.mount")(function* (options: {
        readonly conversationId: string;
        readonly organizationId: string;
        readonly sandbox: VercelSandboxInstance;
      }) {
        if (!enabled) return;
        if (config.accessKeyId === "" || config.secretAccessKey === "") {
          return yield* new CodingWorkspaceAttachmentMountError({
            message: "Attachment storage requires the worker's read-only R2 credentials.",
          });
        }

        const credentials = yield* mintAttachmentCredentials({ ...config, ...options }).pipe(
          Effect.mapError(
            (error) => new CodingWorkspaceAttachmentMountError({ message: error.message }),
          ),
        );
        const temporaryId = randomUUID();
        const temporaryPath = `${ATTACHMENT_CREDENTIAL_PATH}.${temporaryId}`;
        const temporaryProfilePath = `${ATTACHMENT_PROFILE_PATH}.${temporaryId}`;
        const checked = <E extends { readonly message: string }>(
          effect: Effect.Effect<{ readonly exitCode: number }, E>,
        ) =>
          effect.pipe(
            Effect.mapError(
              () =>
                new CodingWorkspaceAttachmentMountError({
                  message: "Attachment storage credentials could not be refreshed.",
                }),
            ),
            Effect.filterOrFail(
              ({ exitCode }) => exitCode === 0,
              () =>
                new CodingWorkspaceAttachmentMountError({
                  message: "Attachment storage credentials could not be refreshed.",
                }),
            ),
          );

        yield* checked(
          options.sandbox.runCommand({
            command: "mkdir",
            args: ["-p", "-m", "700", ATTACHMENT_CREDENTIAL_DIRECTORY],
          }),
        );
        yield* Effect.gen(function* () {
          yield* options.sandbox
            .writeFiles([
              { path: temporaryPath, content: JSON.stringify(credentials), mode: 0o600 },
              {
                path: temporaryProfilePath,
                content: `[profile ${ATTACHMENT_PROFILE}]\ncredential_process = /bin/cat ${ATTACHMENT_CREDENTIAL_PATH}\nregion = auto\n`,
                mode: 0o600,
              },
            ])
            .pipe(
              Effect.mapError(
                () =>
                  new CodingWorkspaceAttachmentMountError({
                    message: "Attachment storage credentials could not be refreshed.",
                  }),
              ),
            );
          yield* checked(
            options.sandbox.runCommand({
              command: "mv",
              args: ["-f", "--", temporaryPath, ATTACHMENT_CREDENTIAL_PATH],
            }),
          );
          yield* checked(
            options.sandbox.runCommand({
              command: "mv",
              args: ["-f", "--", temporaryProfilePath, ATTACHMENT_PROFILE_PATH],
            }),
          );
        }).pipe(
          Effect.ensuring(
            Effect.forEach([temporaryPath, temporaryProfilePath], (path) =>
              options.sandbox.deleteFile({ path }).pipe(Effect.ignore),
            ),
          ),
        );

        yield* mountS3({
          args: ["--read-only"],
          bucket: config.bucket,
          endpoint: config.endpoint,
          environment: {
            AWS_CONFIG_FILE: ATTACHMENT_PROFILE_PATH,
            AWS_PROFILE: ATTACHMENT_PROFILE,
          },
          mountPath: AGENT_ATTACHMENTS_MOUNT_PATH,
          prefix: `${options.organizationId}/${options.conversationId}/`,
          profile: ATTACHMENT_PROFILE,
          sandbox: options.sandbox,
        }).pipe(
          Effect.mapError((error) => {
            const detail = visibleText(error.output, [
              config.accessKeyId,
              config.secretAccessKey,
              credentials.SecretAccessKey,
              credentials.SessionToken,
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
