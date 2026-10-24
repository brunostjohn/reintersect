import type { RunChange, RunChangeKind } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Match, Option, pipe } from "effect";
import { RUN_REPORT_CHANGES_MAX, RUN_REPORT_REFERENCES_MAX } from "./types";

interface ReferenceKindOptions {
  readonly provider: string;
  readonly url: string;
}

const referenceKind = (reference: ReferenceKindOptions) =>
  Match.value(reference).pipe(
    Match.when(
      ({ provider, url }) => provider === "Github" && url.includes("/pull/"),
      (): RunChangeKind => "pull_request",
    ),
    Match.when(
      ({ provider, url }) => provider === "Linear" || url.includes("/issues/"),
      (): RunChangeKind => "issue",
    ),
    Match.orElse((): RunChangeKind => "reference"),
  );

export interface RunRepositoryRecord {
  readonly githubRepositoryId: string;
  readonly owner: string;
  readonly name: string;
  readonly pullRequestNumber: number | null;
  readonly pullRequestUrl: string | null;
  readonly pullRequestState: string | null;
}

export interface RunConfigurationPullRequestRecord {
  readonly githubRepositoryId: string;
  readonly pullRequestNumber: number | null;
  readonly pullRequestUrl: string | null;
  readonly pullRequestState: string | null;
}

export interface RunReferenceRecord {
  readonly provider: string;
  readonly resource: {
    readonly url: string;
    readonly title: string;
    readonly state: string | null;
  };
}

export interface RunRecordsOptions {
  readonly repositories: ReadonlyArray<RunRepositoryRecord>;
  readonly configurationPullRequests: ReadonlyArray<RunConfigurationPullRequestRecord>;
  readonly references: ReadonlyArray<RunReferenceRecord>;
}

interface PullRequestChangeOptions {
  readonly repository: Option.Option<Pick<RunRepositoryRecord, "owner" | "name">>;
  readonly pullRequest: RunConfigurationPullRequestRecord;
}

const pullRequestChange = ({ repository, pullRequest }: PullRequestChangeOptions) =>
  Option.map(
    Option.fromNullable(pullRequest.pullRequestUrl),
    (url): RunChange => ({
      kind: "pull_request",
      title: Option.match(repository, {
        onNone: () => url,
        onSome: ({ owner, name }) => `${owner}/${name}#${pullRequest.pullRequestNumber ?? ""}`,
      }),
      url,
      state: Option.fromNullable(pullRequest.pullRequestState),
    }),
  );

export const runRecords = ({
  repositories,
  configurationPullRequests,
  references,
}: RunRecordsOptions) => {
  const opened = Array.filterMap(repositories, (repository) =>
    pullRequestChange({ repository: Option.some(repository), pullRequest: repository }),
  );
  const configured = Array.filterMap(configurationPullRequests, (pullRequest) =>
    pullRequestChange({
      repository: Array.findFirst(
        repositories,
        ({ githubRepositoryId }) => githubRepositoryId === pullRequest.githubRepositoryId,
      ),
      pullRequest,
    }),
  );
  const changes = pipe(
    [...opened, ...configured],
    Array.dedupeWith((left, right) => left.url === right.url),
    Array.take(RUN_REPORT_CHANGES_MAX),
  );
  const changedUrls = HashSet.fromIterable(Array.map(changes, ({ url }) => url));
  const referenced = pipe(
    references,
    Array.map(
      ({ provider, resource }): RunChange => ({
        kind: referenceKind({ provider, url: resource.url }),
        title: resource.title,
        url: resource.url,
        state: Option.fromNullable(resource.state),
      }),
    ),
    Array.filter(({ url }) => !HashSet.has(changedUrls, url)),
    Array.dedupeWith((left, right) => left.url === right.url),
    Array.take(RUN_REPORT_REFERENCES_MAX),
  );

  return { changes, referenced };
};

const PULL_REQUEST_SELECT = {
  githubRepositoryId: true,
  pullRequestNumber: true,
  pullRequestUrl: true,
  pullRequestState: true,
} as const;

export const loadRunRecords = Effect.fn("circleAgent.runReport.records")(function* (runId: string) {
  const db = yield* PrismaService;

  const [sandbox, references] = yield* Effect.all(
    [
      db.memberAgentConversationCodingSandbox.findUnique({
        where: { conversationId: runId },
        select: {
          repositories: { select: { owner: true, name: true, ...PULL_REQUEST_SELECT } },
          configurationPullRequests: {
            where: { pullRequestUrl: { not: null } },
            select: PULL_REQUEST_SELECT,
            take: RUN_REPORT_CHANGES_MAX,
          },
        },
      }),
      db.referenceOccurrence.findMany({
        where: {
          agentConversationId: runId,
          sourceKind: "agent_message",
          provider: { in: ["Github", "Linear"] },
        },
        orderBy: { createdAt: "asc" },
        select: { provider: true, resource: { select: { url: true, title: true, state: true } } },
        take: RUN_REPORT_CHANGES_MAX + RUN_REPORT_REFERENCES_MAX,
      }),
    ],
    { concurrency: "unbounded" },
  );

  return runRecords({
    repositories: sandbox?.repositories ?? [],
    configurationPullRequests: sandbox?.configurationPullRequests ?? [],
    references,
  });
});
