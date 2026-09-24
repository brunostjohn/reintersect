import type { IntegrationAdapterError } from "@reintersect/effect/errors";
import type { ConnectorMemoryEvent } from "@reintersect/effect/schema";
import { HttpClient } from "@effect/platform";
import {
  createLinearComment,
  readWorkspaceIntegration,
  updateLinearComment,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { Effect, Match, Option, Schema } from "effect";
import { CodingGithubUnavailableError } from "#ai/tools/coding/errors";
import {
  recordGithubAuthFailure,
  recordLinearAuthFailure,
  recordLinearAuthRecovery,
} from "#memory/connectorAuthHealth";
import { GithubCoding } from "#services/githubCoding";
import { createGithubIssueComment, updateGithubIssueComment } from "#services/githubIssueComments";

const LINEAR_COMMENT_SCOPE = "comments:create";
const SCOPE_SEPARATOR = /[\s,]+/u;
const GITHUB_OPERATION = "comment on this pull request";

export class WriteBackSkippedError extends Schema.TaggedError<WriteBackSkippedError>()(
  "WriteBackSkippedError",
  {
    message: Schema.String,
    reason: Schema.Literal("missing_scope", "not_connected"),
  },
) {}

const granolaHasNothingToCommentOn = Effect.fail(
  new WriteBackSkippedError({
    message: "A Granola meeting has no thread Reintersect can comment on.",
    reason: "not_connected",
  }),
);

interface WriteBackAccessOptions {
  readonly event: ConnectorMemoryEvent;
  readonly organizationId: string;
}

const githubAccess = Effect.fn("memory.writeBack.githubAccess")(function* ({
  event,
  organizationId,
}: WriteBackAccessOptions) {
  const github = yield* GithubCoding;

  const details = Option.fromNullable(event.github);

  if (Option.isNone(details)) {
    return yield* new CodingGithubUnavailableError({
      operation: GITHUB_OPERATION,
      message: "This connector event carries no pull request.",
    });
  }

  const credential = yield* github.sandboxCredential({
    orgId: organizationId,
    repositoryIds: [details.value.repositoryId],
  });

  if (Option.isNone(credential)) {
    return yield* new CodingGithubUnavailableError({
      operation: GITHUB_OPERATION,
      message: "This workspace's GitHub connection cannot write to the repository.",
    });
  }

  return {
    accessToken: credential.value.accessToken,
    repositoryFullName: details.value.repositoryFullName,
    number: details.value.number,
  };
});

const linearAccess = Effect.fn("memory.writeBack.linearAccess")(function* ({
  event,
  organizationId,
}: WriteBackAccessOptions) {
  const integrations = yield* WorkspaceIntegrations;

  yield* integrations.ensureFreshForOrg({ orgId: organizationId, providers: ["Linear"] });

  const integration = yield* readWorkspaceIntegration({
    orgId: organizationId,
    provider: "Linear",
  });
  const specifics = Option.flatMap(
    Option.filter(integration, ({ status }) => status === "Active"),
    (row) => Option.fromNullable(row.linearProviderSpecifics),
  );
  const issueId = Option.map(Option.fromNullable(event.linear), (linear) => linear.issueId);

  if (Option.isNone(specifics) || Option.isNone(issueId)) {
    return yield* new WriteBackSkippedError({
      message: "This workspace has no active Linear connection for the issue.",
      reason: "not_connected",
    });
  }

  const scopes = (specifics.value.scope ?? "").split(SCOPE_SEPARATOR);

  if (!scopes.includes(LINEAR_COMMENT_SCOPE)) {
    yield* Effect.logWarning("The Linear connection cannot comment on issues", {
      organizationId,
      externalRef: event.externalRef,
    });

    return yield* new WriteBackSkippedError({
      message: "Reconnect Linear to let Reintersect comment on issues.",
      reason: "missing_scope",
    });
  }

  return { accessToken: specifics.value.accessToken, issueId: issueId.value };
});

interface GithubWriteBackTarget {
  readonly accessToken: string;
  readonly client: HttpClient.HttpClient;
  readonly number: number;
  readonly repositoryFullName: string;
}

const onGithub = <A, R>(
  { event, organizationId }: WriteBackAccessOptions,
  comment: (target: GithubWriteBackTarget) => Effect.Effect<A, CodingGithubUnavailableError, R>,
) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    const access = yield* githubAccess({ event, organizationId });

    return yield* comment({ ...access, client }).pipe(
      Effect.tapError((error) => recordGithubAuthFailure({ error, organizationId })),
    );
  });

interface LinearWriteBackTarget {
  readonly accessToken: string;
  readonly issueId: string;
}

const onLinear = <A, R>(
  { event, organizationId }: WriteBackAccessOptions,
  comment: (target: LinearWriteBackTarget) => Effect.Effect<A, IntegrationAdapterError, R>,
) =>
  Effect.gen(function* () {
    const access = yield* linearAccess({ event, organizationId });

    return yield* comment(access).pipe(
      Effect.tapError((error) => recordLinearAuthFailure({ error, organizationId })),
      Effect.tap(() => recordLinearAuthRecovery(organizationId)),
    );
  });

export interface PostWriteBackCommentOptions extends WriteBackAccessOptions {
  readonly body: string;
}

export const postWriteBackComment = Effect.fn("memory.writeBack.post")(
  ({ body, event, organizationId }: PostWriteBackCommentOptions) =>
    Match.value(event.provider).pipe(
      Match.when("github", () =>
        onGithub({ event, organizationId }, (target) =>
          createGithubIssueComment({ ...target, body }),
        ),
      ),
      Match.when("granola", () => granolaHasNothingToCommentOn),
      Match.when("linear", () =>
        onLinear({ event, organizationId }, (target) => createLinearComment({ ...target, body })),
      ),
      Match.exhaustive,
    ),
);

export interface EditWriteBackCommentOptions extends PostWriteBackCommentOptions {
  readonly commentId: string;
}

export const editWriteBackComment = Effect.fn("memory.writeBack.edit")(
  ({ body, commentId, event, organizationId }: EditWriteBackCommentOptions) =>
    Match.value(event.provider).pipe(
      Match.when("github", () =>
        onGithub({ event, organizationId }, (target) =>
          updateGithubIssueComment({ ...target, body, commentId }),
        ),
      ),
      Match.when("granola", () => granolaHasNothingToCommentOn),
      Match.when("linear", () =>
        onLinear({ event, organizationId }, (target) =>
          updateLinearComment({ ...target, body, commentId }),
        ),
      ),
      Match.exhaustive,
    ),
);
