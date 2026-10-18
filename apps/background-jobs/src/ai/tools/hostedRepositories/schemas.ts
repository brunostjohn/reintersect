import { HostedRepositoryProviderName } from "@reintersect/database/agentTranscript";
import { Schema } from "effect";
import { optionalArgument } from "#ai/tools/lib";

const Identifier = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64));

const SandboxFolder = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(1024));

const KIND_DESCRIPTION = "AppSource, a Reintersect app's source code.";

const REPOSITORY_ID_DESCRIPTION =
  "The repositoryId from ListHostedRepositories, CreateHostedRepository or the sourceRepository that ShowAppPreview returned. Never guess it.";

export const RepositoryIdParameter = Identifier.pipe(
  Schema.annotations({ description: REPOSITORY_ID_DESCRIPTION }),
);

export const CheckoutPathParameter = SandboxFolder.pipe(
  Schema.annotations({
    description:
      "Absolute sandbox path of the clone, as CloneHostedRepository or CreateHostedRepository returned it, such as /reintersect/sandbox/reintersect-apps/oncall-handover.",
  }),
);

export const ListHostedRepositoriesParameters = {
  kind: Schema.optional(
    Schema.Literal("AppSource").annotations({
      description: `Only repositories of this kind. ${KIND_DESCRIPTION}`,
    }),
  ),
  appId: optionalArgument(
    Identifier,
    "Only the repository linked to this app, by its app id from `reintersect deploy --preview --json` or ShowAppPreview.",
  ),
};

export const CreateHostedRepositoryParameters = {
  kind: Schema.Literal("AppSource").pipe(Schema.annotations({ description: KIND_DESCRIPTION })),
  appId: optionalArgument(
    Identifier,
    "The app whose source this repository keeps, from `version.appId` in the JSON that `reintersect deploy --preview --json` printed. Set it for AppSource so the app links to the repository. Never guess it.",
  ),
  name: optionalArgument(
    Schema.String.pipe(Schema.minLength(1), Schema.maxLength(96)),
    "Repository name. Defaults to the app's slug when appId is set, otherwise the folder name. On GitHub a taken name gets -2, -3 and so on.",
  ),
  path: SandboxFolder.pipe(
    Schema.annotations({
      description:
        "Absolute sandbox path of the project folder to keep, such as /reintersect/sandbox/reintersect-apps/oncall-handover. Its files become the first commit, and a folder that already is a git repository keeps its history.",
    }),
  ),
  message: optionalArgument(
    Schema.String.pipe(Schema.minLength(1), Schema.maxLength(500)),
    "Commit message for files that aren't committed yet, in the imperative, such as 'Build the on-call handover block'. Defaults to 'Initial commit'.",
  ),
  provider: Schema.optional(
    HostedRepositoryProviderName.annotations({
      description:
        "Where the repository lives. code_storage keeps it in Reintersect and never creates a GitHub repository: pass it when the member wants the source kept in Reintersect or doesn't want a new GitHub repository. github asks for the workspace's GitHub organization. Leave it out to use GitHub when Reintersect can create one there and Reintersect otherwise.",
    }),
  ),
};

export const CloneHostedRepositoryParameters = {
  repositoryId: RepositoryIdParameter,
  path: optionalArgument(
    SandboxFolder,
    "Absolute sandbox path to clone into. Defaults to /reintersect/sandbox/reintersect-apps/<name>. The folder must not exist yet, or must already be a clone of this repository.",
  ),
};

export const PullHostedRepositoryParameters = {
  repositoryId: RepositoryIdParameter,
  path: CheckoutPathParameter,
};

export const PushHostedRepositoryParameters = {
  repositoryId: RepositoryIdParameter,
  path: CheckoutPathParameter,
  message: optionalArgument(
    Schema.String.pipe(Schema.minLength(1), Schema.maxLength(500)),
    "Commit message for the changes that aren't committed yet, in the imperative, such as 'Add a snooze button'. Defaults to 'Save changes'.",
  ),
};
