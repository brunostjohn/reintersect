import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser, S3Service } from "@reintersect/effect/services";
import { Schema, Scope } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { AGENT_ATTACHMENTS_MOUNT_PATH } from "#services/codingWorkspaceAttachments";
import { CodingConversationContext } from "./context";
import { CodingToolFailure } from "./errors";
import { RepositoryId } from "./schemas";

export const CodingToolDependencies = [
  CodingWorkspace,
  CurrentUser,
  CodingConversationContext,
  Scope.Scope,
  PrismaService,
  S3Service,
  AnalyticsService,
];

export const RepositoryInput = {
  repositoryId: RepositoryId.pipe(
    Schema.annotations({ description: "Repository ID returned by ListRepositories." }),
  ),
};

export const OptionalRepositoryInput = {
  repositoryId: Schema.optional(
    RepositoryId.pipe(
      Schema.annotations({
        description:
          "Repository ID returned by ListRepositories, used only as the base for relative paths inside that already-open repository. Omit for sandbox files, including relative sandbox paths; the sandbox itself is not a repository.",
      }),
    ),
  ),
};

export const isAttachmentMountPath = (path: string) =>
  path === AGENT_ATTACHMENTS_MOUNT_PATH || path.startsWith(`${AGENT_ATTACHMENTS_MOUNT_PATH}/`);

export const CommandParameters = {
  command: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(20_000)),
  repositoryId: Schema.optional(RepositoryId),
  cwd: Schema.optional(
    Schema.String.pipe(
      Schema.maxLength(1024),
      Schema.annotations({
        description:
          "Working directory inside the sandbox. Absolute paths are accepted. Relative paths use the selected repository or the sandbox workspace when repositoryId is omitted.",
      }),
    ),
  ),
  env: Schema.optional(
    Schema.Record({
      key: Schema.String.pipe(Schema.maxLength(128), Schema.pattern(/^[A-Za-z_][A-Za-z0-9_]*$/)),
      value: Schema.String.pipe(
        Schema.maxLength(32 * 1024),
        Schema.filter((value) => !value.includes("\0"), {
          message: () => "Environment values can't contain the null character.",
        }),
      ),
    }),
  ),
};

export const ExistingCommandParameters = {
  commandId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(256)),
};

export { CodingToolFailure };
