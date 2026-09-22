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

export const RepositorySelectorInput = {
  repositoryId: Schema.optional(
    RepositoryId.pipe(
      Schema.annotations({
        description:
          "Repository ID or workDir that OpenRepository returned. Omit when exactly one repository is open.",
      }),
    ),
  ),
};

export const isAttachmentMountPath = (path: string) =>
  path === AGENT_ATTACHMENTS_MOUNT_PATH || path.startsWith(`${AGENT_ATTACHMENTS_MOUNT_PATH}/`);

export const STDERR_CONTEXT_LIMIT = 2000;

export const CommandCwd = Schema.optional(
  Schema.String.pipe(
    Schema.maxLength(1024),
    Schema.annotations({
      description:
        "Working directory. Absolute sandbox path, or relative to the current base directory: the workDir of the only open repository when exactly one is open, otherwise /reintersect/sandbox. Omit to run in that base directory; a command inside a repository checkout runs with that repository's toolchain.",
    }),
  ),
);

export const RUN_COMMAND_DEFAULT_WAIT_MILLISECONDS = 60_000;
export const RUN_COMMAND_MAX_WAIT_MILLISECONDS = 600_000;

export const CommandParameters = {
  command: Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(20_000),
    Schema.annotations({ description: "Shell command run with bash in the working directory." }),
  ),
  cwd: CommandCwd,
  env: Schema.optional(
    Schema.Record({
      key: Schema.String.pipe(
        Schema.maxLength(128),
        Schema.pattern(/^[A-Za-z_][A-Za-z0-9_]*$/),
        Schema.annotations({
          description:
            "Environment variable name. Letters, digits, and underscores only, never starting with a digit.",
        }),
      ),
      value: Schema.String.pipe(
        Schema.maxLength(32 * 1024),
        Schema.filter((value) => !value.includes("\0"), {
          message: () => "Environment values can't contain the null character.",
        }),
        Schema.annotations({
          description: "Environment variable value. The null character is not accepted.",
          jsonSchema: {},
        }),
      ),
    }).pipe(
      Schema.annotations({
        description:
          "Extra environment variables for this command only. Values are hidden from the user; only values under secret-looking keys (SECRET, TOKEN, PASSWORD, KEY, CREDENTIAL, AUTH, COOKIE) are redacted from command output.",
      }),
    ),
  ),
  interactive: Schema.optionalWith(
    Schema.Boolean.pipe(
      Schema.annotations({
        description:
          "Allocate a terminal so prompts and TUIs run; SendCommandInput then delivers keystrokes. Default false: stdin is a pipe and only line input works, so prefer non-interactive flags (--yes, --no-input, CI=1).",
      }),
    ),
    { default: () => false },
  ),
};

export const ExistingCommandParameters = {
  commandId: Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(256),
    Schema.annotations({ description: "Command ID returned by RunCommand or StartCommand." }),
  ),
};

export { CodingToolFailure };
