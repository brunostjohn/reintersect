import type { WebhookPayload as LinearWebhookPayload } from "#schema/linear/index";
import { Array, Option, Schema } from "effect";
import {
  ConnectorProviderSchema,
  githubIssueRef,
  githubJobRef,
  githubPullRequestRef,
  githubRepositoryRef,
  githubRunRef,
  githubWorkflowRef,
  linearIssueRef,
  linearProjectRef,
} from "#schema/connectorEvents";

export const CONNECTOR_RESOURCE_SIGNAL_LIMIT = 20;

const GITHUB_ORIGIN = "https://github.com";

const PREFIX_BOUNDARIES = new Set(["/", "#", ":", "?"]);

const RefText = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(512));

const UrlText = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(1024));

const EntityIdText = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

const HeadShaText = Schema.String.pipe(Schema.pattern(/^[0-9a-f]{7,64}$/u));

const RepositoryFullNameText = Schema.String.pipe(
  Schema.maxLength(256),
  Schema.pattern(/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/u),
);

const RepositoryNameText = Schema.String.pipe(
  Schema.maxLength(128),
  Schema.pattern(/^[A-Za-z0-9._-]+$/u),
);

const LinearIdentifierText = Schema.String.pipe(
  Schema.maxLength(128),
  Schema.pattern(/^[A-Za-z][A-Za-z0-9]*-[1-9][0-9]*$/u),
);

const LinearSlugIdText = Schema.String.pipe(
  Schema.maxLength(128),
  Schema.pattern(/^[A-Za-z0-9]+$/u),
);

const RefNumber = Schema.Number.pipe(Schema.finite(), Schema.int(), Schema.positive());

export const ConnectorResourceRefreshSignalSchema = Schema.TaggedStruct("refresh", {
  externalRef: RefText,
});

export const ConnectorResourceRefreshByHeadShaSignalSchema = Schema.TaggedStruct(
  "refreshByHeadSha",
  { repositoryFullName: RepositoryFullNameText, headSha: HeadShaText },
);

export const ConnectorResourceRefreshByLinearLabelSignalSchema = Schema.TaggedStruct(
  "refreshByLinearLabel",
  { labelId: EntityIdText },
);

export const ConnectorResourceRefreshByLinearProjectSignalSchema = Schema.TaggedStruct(
  "refreshByLinearProject",
  { projectId: EntityIdText },
);

export const ConnectorResourceRefreshByLinearCycleSignalSchema = Schema.TaggedStruct(
  "refreshByLinearCycle",
  { cycleId: EntityIdText },
);

export const ConnectorResourceTombstoneSignalSchema = Schema.TaggedStruct("tombstone", {
  externalRef: RefText,
});

export const ConnectorResourceTombstonePrefixSignalSchema = Schema.TaggedStruct("tombstonePrefix", {
  provider: ConnectorProviderSchema,
  refPrefix: RefText,
  urlPrefix: UrlText,
});

export const ConnectorResourceRenameSignalSchema = Schema.TaggedStruct("rename", {
  provider: ConnectorProviderSchema,
  fromRefPrefix: RefText,
  toRefPrefix: RefText,
  fromUrlPrefix: UrlText,
  toUrlPrefix: UrlText,
});

export const ConnectorResourceSignalSchema = Schema.Union(
  ConnectorResourceRefreshSignalSchema,
  ConnectorResourceRefreshByHeadShaSignalSchema,
  ConnectorResourceRefreshByLinearLabelSignalSchema,
  ConnectorResourceRefreshByLinearProjectSignalSchema,
  ConnectorResourceRefreshByLinearCycleSignalSchema,
  ConnectorResourceTombstoneSignalSchema,
  ConnectorResourceTombstonePrefixSignalSchema,
  ConnectorResourceRenameSignalSchema,
);

export type ConnectorResourceSignal = typeof ConnectorResourceSignalSchema.Type;

export const ConnectorResourceSignalsSchema = Schema.Array(ConnectorResourceSignalSchema).pipe(
  Schema.maxItems(CONNECTOR_RESOURCE_SIGNAL_LIMIT),
);

export const connectorResourcePrefixMatches = (value: string, prefix: string) =>
  value.startsWith(prefix) &&
  (value.length === prefix.length || PREFIX_BOUNDARIES.has(value.charAt(prefix.length)));

export interface ConnectorResourcePrefixRewriteOptions {
  readonly from: string;
  readonly to: string;
  readonly value: string;
}

export const connectorResourceRewritePrefix = ({
  from,
  to,
  value,
}: ConnectorResourcePrefixRewriteOptions) =>
  connectorResourcePrefixMatches(value, from) ? `${to}${value.slice(from.length)}` : value;

const sameSignal = (left: ConnectorResourceSignal, right: ConnectorResourceSignal) =>
  JSON.stringify(left) === JSON.stringify(right);

const boundedSignals = (signals: ReadonlyArray<ConnectorResourceSignal>) =>
  Array.take(Array.dedupeWith(signals, sameSignal), CONNECTOR_RESOURCE_SIGNAL_LIMIT);

const refresh = (externalRef: string): ConnectorResourceSignal => ({
  _tag: "refresh",
  externalRef,
});

const tombstone = (externalRef: string): ConnectorResourceSignal => ({
  _tag: "tombstone",
  externalRef,
});

const githubUrlPrefix = (repositoryFullName: string) => `${GITHUB_ORIGIN}/${repositoryFullName}`;

const githubRepositoryRemoval = (
  repositoryFullName: string,
): ReadonlyArray<ConnectorResourceSignal> => [
  {
    _tag: "tombstonePrefix",
    provider: "github",
    refPrefix: githubRepositoryRef(repositoryFullName),
    urlPrefix: githubUrlPrefix(repositoryFullName),
  },
];

const GITHUB_REF_KINDS = ["pr", "issue", "file", "workflow", "run", "job", "repo"] as const;

interface GithubRenameOptions {
  readonly from: string;
  readonly to: string;
}

const githubRepositoryRename = ({
  from,
  to,
}: GithubRenameOptions): ReadonlyArray<ConnectorResourceSignal> =>
  Array.map(GITHUB_REF_KINDS, (kind) => ({
    _tag: "rename" as const,
    provider: "github" as const,
    fromRefPrefix: `github:${kind}:${from}`,
    toRefPrefix: `github:${kind}:${to}`,
    fromUrlPrefix: githubUrlPrefix(from),
    toUrlPrefix: githubUrlPrefix(to),
  }));

const GithubRepositorySchema = Schema.Struct({ full_name: RepositoryFullNameText });

const GithubPullRequestEventSchema = Schema.Struct({
  repository: GithubRepositorySchema,
  pull_request: Schema.Struct({ number: RefNumber }),
});

const GithubIssueEventSchema = Schema.Struct({
  action: Schema.String,
  repository: GithubRepositorySchema,
  issue: Schema.Struct({
    number: RefNumber,
    pull_request: Schema.optional(Schema.NullOr(Schema.Unknown)),
  }),
});

const GithubWorkflowRunEventSchema = Schema.Struct({
  repository: GithubRepositorySchema,
  workflow: Schema.optional(Schema.NullOr(Schema.Struct({ id: RefNumber }))),
  workflow_run: Schema.Struct({
    id: RefNumber,
    run_attempt: Schema.optional(Schema.NullOr(RefNumber)),
    workflow_id: Schema.optional(Schema.NullOr(RefNumber)),
  }),
});

const GithubWorkflowJobEventSchema = Schema.Struct({
  repository: GithubRepositorySchema,
  workflow_job: Schema.Struct({ id: RefNumber, run_id: RefNumber }),
});

const GithubCheckRunEventSchema = Schema.Struct({
  repository: GithubRepositorySchema,
  check_run: Schema.Struct({ head_sha: HeadShaText }),
});

const GithubCheckSuiteEventSchema = Schema.Struct({
  repository: GithubRepositorySchema,
  check_suite: Schema.Struct({ head_sha: HeadShaText }),
});

const GithubOwnerLoginSchema = Schema.Struct({ login: RepositoryNameText });

const GithubRepositoryEventSchema = Schema.Struct({
  action: Schema.String,
  repository: GithubRepositorySchema,
  changes: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        repository: Schema.optional(
          Schema.NullOr(
            Schema.Struct({
              name: Schema.optional(Schema.NullOr(Schema.Struct({ from: RepositoryNameText }))),
            }),
          ),
        ),
        owner: Schema.optional(
          Schema.NullOr(
            Schema.Struct({
              from: Schema.optional(
                Schema.NullOr(
                  Schema.Struct({
                    organization: Schema.optional(Schema.NullOr(GithubOwnerLoginSchema)),
                    user: Schema.optional(Schema.NullOr(GithubOwnerLoginSchema)),
                  }),
                ),
              ),
            }),
          ),
        ),
      }),
    ),
  ),
});

const GithubInstallationEventSchema = Schema.Struct({
  action: Schema.String,
  repositories: Schema.optional(Schema.NullOr(Schema.Array(Schema.Unknown))),
  repositories_removed: Schema.optional(Schema.NullOr(Schema.Array(Schema.Unknown))),
});

const GithubRemovedRepositorySchema = Schema.Struct({ full_name: RepositoryFullNameText });

const decodePullRequestEvent = Schema.decodeUnknownOption(GithubPullRequestEventSchema);
const decodeIssueEvent = Schema.decodeUnknownOption(GithubIssueEventSchema);
const decodeWorkflowRunEvent = Schema.decodeUnknownOption(GithubWorkflowRunEventSchema);
const decodeWorkflowJobEvent = Schema.decodeUnknownOption(GithubWorkflowJobEventSchema);
const decodeCheckRunEvent = Schema.decodeUnknownOption(GithubCheckRunEventSchema);
const decodeCheckSuiteEvent = Schema.decodeUnknownOption(GithubCheckSuiteEventSchema);
const decodeRepositoryEvent = Schema.decodeUnknownOption(GithubRepositoryEventSchema);
const decodeInstallationEvent = Schema.decodeUnknownOption(GithubInstallationEventSchema);
const decodeRemovedRepository = Schema.decodeUnknownOption(GithubRemovedRepositorySchema);
const decodeLinearIdentifier = Schema.decodeUnknownOption(LinearIdentifierText);
const decodeLinearSlugId = Schema.decodeUnknownOption(LinearSlugIdText);

const noSignals: ReadonlyArray<ConnectorResourceSignal> = [];

const pullRequestSignals = (payload: unknown) =>
  Option.match(decodePullRequestEvent(payload), {
    onNone: () => noSignals,
    onSome: ({ pull_request: pullRequest, repository }) => [
      refresh(
        githubPullRequestRef({
          repositoryFullName: repository.full_name,
          number: pullRequest.number,
        }),
      ),
    ],
  });

const GITHUB_ISSUE_REMOVAL_ACTIONS = ["deleted", "transferred"];

const issueEventSignals = (payload: unknown) =>
  Option.match(decodeIssueEvent(payload), {
    onNone: () => noSignals,
    onSome: ({ action, issue, repository }) => {
      const reference = githubIssueRef({
        repositoryFullName: repository.full_name,
        number: issue.number,
      });

      return Array.contains(GITHUB_ISSUE_REMOVAL_ACTIONS, action)
        ? [tombstone(reference)]
        : [refresh(reference)];
    },
  });

const issueCommentSignals = (payload: unknown) =>
  Option.match(decodeIssueEvent(payload), {
    onNone: () => noSignals,
    onSome: ({ issue, repository }) => [
      refresh(
        issue.pull_request === null || issue.pull_request === undefined
          ? githubIssueRef({ repositoryFullName: repository.full_name, number: issue.number })
          : githubPullRequestRef({
              repositoryFullName: repository.full_name,
              number: issue.number,
            }),
      ),
    ],
  });

const workflowRunSignals = (payload: unknown) =>
  Option.match(decodeWorkflowRunEvent(payload), {
    onNone: () => noSignals,
    onSome: ({ repository, workflow, workflow_run: run }) => {
      const repositoryFullName = repository.full_name;
      const workflowId = Option.orElse(Option.fromNullable(run.workflow_id), () =>
        Option.map(Option.fromNullable(workflow), ({ id }) => id),
      );

      return Array.getSomes([
        Option.map(Option.fromNullable(run.run_attempt), (attempt) =>
          refresh(githubRunRef({ repositoryFullName, runId: run.id, attempt })),
        ),
        Option.some(refresh(githubRunRef({ repositoryFullName, runId: run.id }))),
        Option.map(workflowId, (id) =>
          refresh(githubWorkflowRef({ repositoryFullName, workflowId: String(id) })),
        ),
      ]);
    },
  });

const workflowJobSignals = (payload: unknown) =>
  Option.match(decodeWorkflowJobEvent(payload), {
    onNone: () => noSignals,
    onSome: ({ repository, workflow_job: job }) => [
      refresh(
        githubJobRef({
          repositoryFullName: repository.full_name,
          runId: job.run_id,
          jobId: job.id,
        }),
      ),
      refresh(githubRunRef({ repositoryFullName: repository.full_name, runId: job.run_id })),
    ],
  });

const headShaSignals = (
  repositoryFullName: string,
  headSha: string,
): ReadonlyArray<ConnectorResourceSignal> => [
  { _tag: "refreshByHeadSha", repositoryFullName, headSha },
];

const checkRunSignals = (payload: unknown) =>
  Option.match(decodeCheckRunEvent(payload), {
    onNone: () => noSignals,
    onSome: ({ check_run: check, repository }) =>
      headShaSignals(repository.full_name, check.head_sha),
  });

const checkSuiteSignals = (payload: unknown) =>
  Option.match(decodeCheckSuiteEvent(payload), {
    onNone: () => noSignals,
    onSome: ({ check_suite: check, repository }) =>
      headShaSignals(repository.full_name, check.head_sha),
  });

type GithubRepositoryEvent = typeof GithubRepositoryEventSchema.Type;

const repositorySegment = (repositoryFullName: string, index: number) =>
  repositoryFullName.split("/")[index];

const renamedFullName = ({ changes, repository }: GithubRepositoryEvent) =>
  Option.map(Option.fromNullable(changes?.repository?.name?.from), (name) =>
    [repositorySegment(repository.full_name, 0), name].join("/"),
  );

const transferredFullName = ({ changes, repository }: GithubRepositoryEvent) => {
  const previous = Option.fromNullable(changes?.owner?.from);

  return Option.map(
    Option.firstSomeOf([
      Option.flatMapNullable(previous, ({ organization }) => organization?.login),
      Option.flatMapNullable(previous, ({ user }) => user?.login),
    ]),
    (login) => [login, repositorySegment(repository.full_name, 1)].join("/"),
  );
};

const REPOSITORY_REFRESH_ACTIONS = ["archived", "unarchived", "edited"];

const previousFullName = (event: GithubRepositoryEvent) => {
  if (event.action === "renamed") return renamedFullName(event);
  if (event.action === "transferred") return transferredFullName(event);

  return Option.none<string>();
};

const repositoryEventSignals = (event: GithubRepositoryEvent) => {
  if (event.action === "deleted") return githubRepositoryRemoval(event.repository.full_name);
  if (Array.contains(REPOSITORY_REFRESH_ACTIONS, event.action)) {
    return [refresh(githubRepositoryRef(event.repository.full_name))];
  }

  const previous = Option.filter(
    previousFullName(event),
    (from) => from !== event.repository.full_name,
  );

  return Option.match(previous, {
    onNone: () => noSignals,
    onSome: (from) => githubRepositoryRename({ from, to: event.repository.full_name }),
  });
};

const repositorySignals = (payload: unknown) =>
  Option.match(decodeRepositoryEvent(payload), {
    onNone: () => noSignals,
    onSome: repositoryEventSignals,
  });

const removedRepositoryNames = (entries: ReadonlyArray<unknown>) =>
  Array.filterMap(entries, (entry) =>
    Option.map(decodeRemovedRepository(entry), ({ full_name: fullName }) => fullName),
  );

const installationSignals = (payload: unknown) =>
  Option.match(decodeInstallationEvent(payload), {
    onNone: () => noSignals,
    onSome: ({ action, repositories, repositories_removed: removed }) => {
      const dropped = removedRepositoryNames([
        ...(removed ?? []),
        ...(action === "deleted" ? (repositories ?? []) : []),
      ]);

      return Array.flatMap(Array.dedupe(dropped), githubRepositoryRemoval);
    },
  });

export interface GithubResourceSignalOptions {
  readonly event: string;
  readonly payload: unknown;
}

const GITHUB_PULL_REQUEST_EVENTS = [
  "pull_request",
  "pull_request_review",
  "pull_request_review_comment",
];

export const githubResourceSignals = ({
  event,
  payload,
}: GithubResourceSignalOptions): ReadonlyArray<ConnectorResourceSignal> => {
  if (Array.contains(GITHUB_PULL_REQUEST_EVENTS, event)) {
    return boundedSignals(pullRequestSignals(payload));
  }
  if (event === "issues") return boundedSignals(issueEventSignals(payload));
  if (event === "issue_comment") return boundedSignals(issueCommentSignals(payload));
  if (event === "workflow_run") return boundedSignals(workflowRunSignals(payload));
  if (event === "workflow_job") return boundedSignals(workflowJobSignals(payload));
  if (event === "check_run") return boundedSignals(checkRunSignals(payload));
  if (event === "check_suite") return boundedSignals(checkSuiteSignals(payload));
  if (event === "repository") return boundedSignals(repositorySignals(payload));
  if (event === "installation" || event === "installation_repositories") {
    return boundedSignals(installationSignals(payload));
  }

  return noSignals;
};

type LinearIssuePayload = Extract<LinearWebhookPayload, { type: "Issue" }>;

type LinearProjectPayload = Extract<LinearWebhookPayload, { type: "Project" }>;

type LinearCyclePayload = Extract<LinearWebhookPayload, { type: "Cycle" }>;

type LinearIssueLabelPayload = Extract<LinearWebhookPayload, { type: "IssueLabel" }>;

type LinearCommentPayload = Extract<LinearWebhookPayload, { type: "Comment" }>;

const linearIssueSignals = (payload: LinearIssuePayload) =>
  Option.match(decodeLinearIdentifier(payload.data.identifier), {
    onNone: () => noSignals,
    onSome: (identifier) =>
      payload.action === "remove" || payload.data.trashed === true
        ? [tombstone(linearIssueRef(identifier))]
        : [refresh(linearIssueRef(identifier))],
  });

const linearProjectSignals = (
  payload: LinearProjectPayload,
): ReadonlyArray<ConnectorResourceSignal> => {
  const ownRef = Option.map(decodeLinearSlugId(payload.data.slugId), (slugId) =>
    payload.action === "remove"
      ? tombstone(linearProjectRef(slugId))
      : refresh(linearProjectRef(slugId)),
  );

  return [
    ...Array.getSomes([ownRef]),
    { _tag: "refreshByLinearProject", projectId: payload.data.id },
  ];
};

const linearCycleSignals = (
  payload: LinearCyclePayload,
): ReadonlyArray<ConnectorResourceSignal> => [
  { _tag: "refreshByLinearCycle", cycleId: payload.data.id },
];

const linearLabelSignals = (
  payload: LinearIssueLabelPayload,
): ReadonlyArray<ConnectorResourceSignal> =>
  payload.action === "update" || payload.action === "remove"
    ? [{ _tag: "refreshByLinearLabel", labelId: payload.data.id }]
    : noSignals;

const linearCommentSignals = (payload: LinearCommentPayload) =>
  Option.match(
    Option.flatMap(Option.fromNullable(payload.data.issue), ({ identifier }) =>
      decodeLinearIdentifier(identifier),
    ),
    {
      onNone: () => noSignals,
      onSome: (identifier) => [refresh(linearIssueRef(identifier))],
    },
  );

export const linearResourceSignals = (
  payload: LinearWebhookPayload,
): ReadonlyArray<ConnectorResourceSignal> => {
  if ("_tag" in payload) return noSignals;
  if (payload.type === "Issue") return boundedSignals(linearIssueSignals(payload));
  if (payload.type === "Project") return boundedSignals(linearProjectSignals(payload));
  if (payload.type === "Cycle") return boundedSignals(linearCycleSignals(payload));
  if (payload.type === "IssueLabel") return boundedSignals(linearLabelSignals(payload));
  if (payload.type === "Comment") return boundedSignals(linearCommentSignals(payload));

  return noSignals;
};
