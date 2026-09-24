import type { ConnectorMemoryJobEvent, IntegrationProviderValue } from "@reintersect/effect/schema";
import { MemoryRepositoryAccess } from "@reintersect/agent-memory";
import {
  GRANOLA_WORKSPACE_FOLDER_ID,
  GranolaNotePointerSchema,
  granolaNoteRef,
  IntegrationProviderSchema,
} from "@reintersect/effect/schema";
import {
  GranolaClient,
  listLinearTeamIssuesSince,
  mapGithubPullRequestHistory,
  mapLinearIssueHistory,
  readWorkspaceIntegration,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import {
  listMergedPullRequestsSince,
  listPullRequestReviews,
} from "@reintersect/effect/services/githubPullRequests";
import { Array, Effect, Match, Option, pipe, Redacted, Schema } from "effect";
import {
  recordGithubAdapterAuthFailure,
  recordLinearAuthFailure,
  recordLinearAuthRecovery,
} from "#memory/connectorAuthHealth";
import { GithubCoding } from "#services/githubCoding";

const GITHUB_FIRST_PAGE = 1;
const GITHUB_REVIEW_CONCURRENCY = 2;
const GRANOLA_BACKFILL_EVENT_TYPE = "note.generated";

export class ConnectorNotConnectedError extends Schema.TaggedError<ConnectorNotConnectedError>()(
  "ConnectorNotConnectedError",
  { provider: IntegrationProviderSchema },
) {}

const GithubBackfillCursorSchema = Schema.TaggedStruct("github", { page: Schema.Number });
const GranolaBackfillCursorSchema = Schema.TaggedStruct("granola", { cursor: Schema.String });
const LinearBackfillCursorSchema = Schema.TaggedStruct("linear", { after: Schema.String });

const ConnectorBackfillCursorSchema = Schema.Union(
  GithubBackfillCursorSchema,
  GranolaBackfillCursorSchema,
  LinearBackfillCursorSchema,
);

export type ConnectorBackfillCursor = typeof ConnectorBackfillCursorSchema.Type;

export const connectorBackfillCursor = Schema.decodeUnknownOption(ConnectorBackfillCursorSchema);

export const connectorBackfillCursorKey = (cursor: Option.Option<ConnectorBackfillCursor>) =>
  Option.match(cursor, {
    onNone: () => "start",
    onSome: Match.type<ConnectorBackfillCursor>().pipe(
      Match.tag("github", ({ page }) => `github:${page}`),
      Match.tag("granola", (granola) => `granola:${granola.cursor}`),
      Match.tag("linear", ({ after }) => `linear:${after}`),
      Match.exhaustive,
    ),
  });

const cursorTagged = <Tag extends ConnectorBackfillCursor["_tag"]>(
  cursor: Option.Option<ConnectorBackfillCursor>,
  tag: Tag,
) =>
  Option.filter(
    cursor,
    (value): value is Extract<ConnectorBackfillCursor, { readonly _tag: Tag }> =>
      value._tag === tag,
  );

export interface CoveredImportWindow {
  readonly since: Date;
  readonly until: Date;
}

export const uncoveredBy =
  (covered: Option.Option<CoveredImportWindow>) => (timestamp: string | null | undefined) =>
    Option.match(covered, {
      onNone: () => true,
      onSome: ({ since, until }) => {
        const at = Date.parse(timestamp ?? "");

        return Number.isNaN(at) || at < since.getTime() || at > until.getTime();
      },
    });

export interface ReadProviderPageOptions {
  readonly covered: Option.Option<CoveredImportWindow>;
  readonly cursor: Option.Option<ConnectorBackfillCursor>;
  readonly externalId: string;
  readonly externalName: Option.Option<string>;
  readonly organizationId: string;
  readonly provider: IntegrationProviderValue;
  readonly sinceAt: Date;
}

interface ConnectorBackfillPage {
  readonly cursor: Option.Option<ConnectorBackfillCursor>;
  readonly events: ReadonlyArray<ConnectorMemoryJobEvent>;
}

const githubPage = Effect.fn("memory.connectorBackfill.githubPage")(function* ({
  covered,
  cursor,
  externalId,
  externalName,
  organizationId,
  sinceAt,
}: ReadProviderPageOptions) {
  const githubCoding = yield* GithubCoding;
  const repositoryAccess = yield* MemoryRepositoryAccess;

  const { verified } = yield* repositoryAccess.accessibleRepositoryIds({
    orgId: organizationId,
    repositoryIds: [externalId],
  });

  if (!verified.has(externalId) || Option.isNone(externalName))
    return yield* new ConnectorNotConnectedError({ provider: "Github" });

  const credential = yield* githubCoding.sandboxCredential({
    orgId: organizationId,
    repositoryIds: [externalId],
  });

  if (Option.isNone(credential))
    return yield* new ConnectorNotConnectedError({ provider: "Github" });

  const fullName = externalName.value;
  const installationToken = Redacted.make(credential.value.accessToken);
  const pageNumber = Option.match(cursorTagged(cursor, "github"), {
    onNone: () => GITHUB_FIRST_PAGE,
    onSome: (github) => github.page,
  });
  const { exhausted, pullRequests } = yield* listMergedPullRequestsSince({
    fullName,
    installationToken,
    page: pageNumber,
    since: sinceAt,
  }).pipe(Effect.tapError((error) => recordGithubAdapterAuthFailure({ error, organizationId })));
  const uncovered = uncoveredBy(covered);
  const fresh = Array.filter(pullRequests, (pullRequest) =>
    uncovered(pullRequest.merged_at ?? pullRequest.updated_at),
  );
  const events = yield* Effect.forEach(
    fresh,
    (pullRequest) =>
      listPullRequestReviews({
        fullName,
        installationToken,
        number: pullRequest.number,
      }).pipe(
        Effect.tapError((error) => recordGithubAdapterAuthFailure({ error, organizationId })),
        Effect.map((reviews) =>
          mapGithubPullRequestHistory({ pullRequest, repositoryId: externalId, reviews }),
        ),
      ),
    { concurrency: GITHUB_REVIEW_CONCURRENCY },
  );

  const result: ConnectorBackfillPage = {
    cursor: exhausted
      ? Option.none<ConnectorBackfillCursor>()
      : Option.some(GithubBackfillCursorSchema.make({ page: pageNumber + 1 })),
    events,
  };

  return result;
});

const granolaPage = Effect.fn("memory.connectorBackfill.granolaPage")(function* ({
  covered,
  cursor,
  externalId,
  organizationId,
  sinceAt,
}: ReadProviderPageOptions) {
  const integration = yield* readWorkspaceIntegration({
    orgId: organizationId,
    provider: "Granola",
  });
  const apiKey = pipe(
    integration,
    Option.filter(({ status }) => status === "Active"),
    Option.flatMapNullable((row) => row.granolaProviderSpecifics?.accessToken),
    Option.map(Redacted.make),
  );

  if (Option.isNone(apiKey)) return yield* new ConnectorNotConnectedError({ provider: "Granola" });

  const granolaClient = yield* GranolaClient;
  const page = yield* granolaClient.listNotes({
    apiKey: apiKey.value,
    createdAfter: sinceAt.toISOString(),
    cursor: Option.getOrUndefined(
      Option.map(cursorTagged(cursor, "granola"), (granola) => granola.cursor),
    ),
    folderId: externalId === GRANOLA_WORKSPACE_FOLDER_ID ? undefined : externalId,
  });

  const uncovered = uncoveredBy(covered);
  const result: ConnectorBackfillPage = {
    cursor: page.hasMore
      ? Option.map(Option.fromNullable(page.cursor), (value) =>
          GranolaBackfillCursorSchema.make({ cursor: value }),
        )
      : Option.none<ConnectorBackfillCursor>(),
    events: pipe(
      page.notes,
      Array.filter((note) => uncovered(note.created_at)),
      Array.map((note) =>
        GranolaNotePointerSchema.make({
          eventId: `backfill:${note.updated_at}`,
          eventType: GRANOLA_BACKFILL_EVENT_TYPE,
          externalRef: granolaNoteRef(note.id),
          noteId: note.id,
        }),
      ),
    ),
  };

  return result;
});

const linearPage = Effect.fn("memory.connectorBackfill.linearPage")(function* ({
  covered,
  cursor,
  externalId,
  organizationId,
  sinceAt,
}: ReadProviderPageOptions) {
  const integrations = yield* WorkspaceIntegrations;

  yield* integrations.ensureFreshForOrg({ orgId: organizationId, providers: ["Linear"] });

  const integration = yield* readWorkspaceIntegration({
    orgId: organizationId,
    provider: "Linear",
  });
  const accessToken = pipe(
    integration,
    Option.filter(({ status }) => status === "Active"),
    Option.flatMapNullable((row) => row.linearProviderSpecifics?.accessToken),
    Option.map(Redacted.make),
  );

  if (Option.isNone(accessToken))
    return yield* new ConnectorNotConnectedError({ provider: "Linear" });

  const { issues, pageInfo } = yield* listLinearTeamIssuesSince({
    accessToken: accessToken.value,
    after: Option.getOrUndefined(Option.map(cursorTagged(cursor, "linear"), ({ after }) => after)),
    since: sinceAt,
    teamId: externalId,
  }).pipe(
    Effect.tapError((error) => recordLinearAuthFailure({ error, organizationId })),
    Effect.tap(() => recordLinearAuthRecovery(organizationId)),
  );

  const uncovered = uncoveredBy(covered);
  const result: ConnectorBackfillPage = {
    cursor: pageInfo.hasNextPage
      ? Option.map(Option.fromNullable(pageInfo.endCursor), (after) =>
          LinearBackfillCursorSchema.make({ after }),
        )
      : Option.none<ConnectorBackfillCursor>(),
    events: pipe(
      issues,
      Array.filter((issue) => uncovered(issue.updatedAt)),
      Array.map(mapLinearIssueHistory),
    ),
  };

  return result;
});

export const readProviderPage = Effect.fn("memory.connectorBackfill.readProviderPage")(
  (options: ReadProviderPageOptions) =>
    Match.value(options.provider).pipe(
      Match.when("Github", () => githubPage(options)),
      Match.when("Granola", () => granolaPage(options)),
      Match.when("Linear", () => linearPage(options)),
      Match.exhaustive,
    ),
);
