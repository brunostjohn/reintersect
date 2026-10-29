import type { ActivitySession, Prisma } from "@reintersect/database";
import type {
  AgentConversationPurpose,
  ConnectorResourceDetails,
} from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type {
  ExecutionBriefLinkedPost,
  ExecutionBriefOptions,
  ExecutionBriefResource,
  ExecutionLinkRelationship,
  ExecutionResourceKind,
  ExecutionResourceRelationship,
} from "#ai/prompts/index";
import { PrismaService, teamAccessibleBy } from "@reintersect/database";
import {
  connectorResourceDetailsOf,
  connectorResourceLabel,
  connectorResourceRefDetails,
  connectorResourceStateOf,
  getConversationPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Match, Option, Order, pipe } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { EXECUTION_RESOURCE_KINDS, executionBriefSection } from "#ai/prompts/index";

export const EXECUTION_RESOURCE_LIMIT = 12;

export const EXECUTION_LINKED_POST_LIMIT = 8;

const LINK_ROW_LIMIT = EXECUTION_LINKED_POST_LIMIT * 3;

const LEDGER_URL_MAX_CHARS = 500;

const HTTP_URL = /^https?:\/\/\S+$/u;

const RESOURCE_RANK: Record<ExecutionResourceRelationship, number> = {
  linked: 0,
  "links here": 1,
  commented: 2,
  related: 3,
};

const LINK_RANK: Record<ExecutionLinkRelationship, number> = {
  mentions: 0,
  "mentioned in": 1,
  related: 2,
};

const RESOURCE_SELECT = {
  boundBy: true,
  externalRef: true,
  provider: true,
  reason: true,
  resource: {
    select: {
      authorLogin: true,
      authorName: true,
      description: true,
      details: true,
      goneAt: true,
      state: true,
      title: true,
      url: true,
    },
  },
} satisfies Prisma.PostResourceSelect;

const LINKED_POST_SELECT = {
  id: true,
  title: true,
  team: { select: { slug: true } },
} satisfies Prisma.TeamMessageBoardPostSelect;

const LINK_SELECT = {
  fromPostId: true,
  toPostId: true,
  kind: true,
  reason: true,
  score: true,
  fromPost: { select: LINKED_POST_SELECT },
  toPost: { select: LINKED_POST_SELECT },
} satisfies Prisma.PostLinkSelect;

type ResourceRow = Prisma.PostResourceGetPayload<{ select: typeof RESOURCE_SELECT }>;

type LinkRow = Prisma.PostLinkGetPayload<{ select: typeof LINK_SELECT }>;

interface LinkEntry {
  readonly postId: string;
  readonly reason: string | null;
  readonly relationship: ExecutionLinkRelationship;
  readonly score: number;
  readonly title: string;
  readonly teamSlug: string;
}

const optionalText = (value: string | null | undefined) =>
  pipe(
    Option.fromNullable(value),
    Option.map((text) => text.trim()),
    Option.filter((text) => text.length > 0),
    Option.getOrNull,
  );

const ledgerUrl = (value: string) => {
  const candidate = value.trim().slice(0, LEDGER_URL_MAX_CHARS);

  return HTTP_URL.test(candidate) ? candidate : null;
};

const resourceRelationship = (boundBy: ResourceRow["boundBy"]) =>
  Match.value(boundBy).pipe(
    Match.when("post", () => "linked" as const),
    Match.when("tool", () => "links here" as const),
    Match.when("write_back", () => "commented" as const),
    Match.orElse(() => "related" as const),
  );

const linkRelationship = (kind: LinkRow["kind"], outgoing: boolean) =>
  Match.value(kind).pipe(
    Match.when("mention", () => (outgoing ? ("mentions" as const) : ("mentioned in" as const))),
    Match.orElse(() => "related" as const),
  );

const detailsKind = (details: ConnectorResourceDetails): ExecutionResourceKind =>
  Match.value(details).pipe(
    Match.tag("github", (github) =>
      Match.value(github).pipe(
        Match.discriminatorsExhaustive("kind")({
          repository: () => "repository" as const,
          pull_request: () => "pull request" as const,
          issue: () => "issue" as const,
          file: () => "file" as const,
          workflow: () => "workflow" as const,
          run: () => "run" as const,
          job: () => "job" as const,
        }),
      ),
    ),
    Match.tag("linear", (linear) =>
      Match.value(linear).pipe(
        Match.discriminatorsExhaustive("kind")({
          issue: () => "issue" as const,
          project: () => "project" as const,
          cycle: () => "cycle" as const,
          comment: () => "comment" as const,
        }),
      ),
    ),
    Match.tag("granola", () => "note" as const),
    Match.tag("web", () => "web page" as const),
    Match.tag("reintersect", (reintersect) =>
      Match.value(reintersect).pipe(
        Match.discriminatorsExhaustive("kind")({
          post: () => "conversation" as const,
          message: () => "message" as const,
          decision: () => "decision" as const,
          agent: () => "agent chat" as const,
          call: () => "call" as const,
          story: () => "story" as const,
          person: () => "person" as const,
          circle: () => "circle" as const,
        }),
      ),
    ),
    Match.tag("integration", () => "integration item" as const),
    Match.exhaustive,
  );

const resourceKind = (row: ResourceRow, synced: Option.Option<ConnectorResourceDetails>) =>
  detailsKind(
    Option.getOrElse(synced, () =>
      connectorResourceRefDetails({
        externalRef: row.externalRef,
        provider: row.provider,
        url: row.resource.url,
      }),
    ),
  );

const GITHUB_ISSUE_CLOSED_STATUSES: Record<string, string> = {
  Duplicate: "Closed (duplicate)",
  "Not planned": "Closed (not planned)",
};

const githubFileStatus = (details: { path?: string; ref?: string }, label: string) => {
  const path = optionalText(details.path);
  const ref = optionalText(details.ref);

  if (path === null) return label;

  return ref === null ? path : `${path} @ ${ref}`;
};

const syncedStatus = (details: ConnectorResourceDetails, label: string) => {
  if (details._tag !== "github") return label;
  if (details.kind === "issue") return GITHUB_ISSUE_CLOSED_STATUSES[label] ?? label;

  return details.kind === "file" ? githubFileStatus(details, label) : label;
};

const resourceStatus = (row: ResourceRow, synced: Option.Option<ConnectorResourceDetails>) => {
  if (Option.isNone(synced) && optionalText(row.resource.state) === null) return null;

  const { label } = connectorResourceStateOf(row.resource);

  return Option.match(synced, {
    onNone: () => label,
    onSome: (details) => syncedStatus(details, label),
  });
};

const byResourceStrength = Order.combine(
  Order.mapInput(Order.boolean, (resource: ExecutionBriefResource) => resource.gone),
  Order.mapInput(
    Order.number,
    (resource: ExecutionBriefResource) => RESOURCE_RANK[resource.relationship],
  ),
);

const byLinkStrength = Order.combine(
  Order.mapInput(Order.number, (entry: LinkEntry) => LINK_RANK[entry.relationship]),
  Order.mapInput(Order.number, (entry: LinkEntry) => -entry.score),
);

const toResource = (row: ResourceRow): ExecutionBriefResource => {
  const synced = connectorResourceDetailsOf(row.resource.details);

  return {
    provider: row.provider,
    kind: resourceKind(row, synced),
    title: optionalText(row.resource.title) ?? connectorResourceLabel(row.externalRef),
    state: optionalText(row.resource.state),
    status: resourceStatus(row, synced),
    gone: row.resource.goneAt instanceof Date,
    url: ledgerUrl(row.resource.url),
    author: optionalText(row.resource.authorName ?? row.resource.authorLogin),
    description: optionalText(row.resource.description),
    relationship: resourceRelationship(row.boundBy),
    reason: optionalText(row.reason),
  };
};

const toLinkEntry = (postId: string, row: LinkRow): LinkEntry => {
  const outgoing = row.fromPostId === postId;
  const other = outgoing ? row.toPost : row.fromPost;

  return {
    postId: other.id,
    reason: optionalText(row.reason),
    relationship: linkRelationship(row.kind, outgoing),
    score: row.score ?? 0,
    title: agentDocToMarkdown(other.title as JSONContent),
    teamSlug: other.team.slug,
  };
};

const toLinkedPost = (entry: LinkEntry): ExecutionBriefLinkedPost => ({
  title: entry.title,
  permalink: getConversationPermalink({
    origin: appUrl,
    postId: entry.postId,
    teamSlug: entry.teamSlug,
  }),
  relationship: entry.relationship,
  reason: entry.reason,
});

export const boundPostResourcesWhere = (postId: string, user: ActivitySession) =>
  ({
    postId,
    dismissedAt: null,
    boundBy: { not: "dismissed" },
    post: { team: teamAccessibleBy(user) },
    resource: {
      OR: [
        { restricted: false },
        { memberAccess: { some: { memberId: user.memberId, granted: true } } },
      ],
    },
  }) satisfies Prisma.PostResourceWhereInput;

export interface ExecutionResourcesOptions {
  readonly postId: string;
  readonly user: ActivitySession;
}

export const loadExecutionResources = Effect.fn("ai.executionResources.load")(function* ({
  postId,
  user,
}: ExecutionResourcesOptions) {
  const db = yield* PrismaService;

  const readable = { team: teamAccessibleBy(user) } satisfies Prisma.TeamMessageBoardPostWhereInput;
  const [resourceRows, linkRows] = yield* Effect.all(
    [
      db.postResource.findMany({
        where: boundPostResourcesWhere(postId, user),
        select: RESOURCE_SELECT,
        orderBy: [{ boundBy: "asc" }, { createdAt: "asc" }],
        take: EXECUTION_RESOURCE_LIMIT,
      }),
      db.postLink.findMany({
        where: {
          dismissedAt: null,
          OR: [
            { fromPostId: postId, fromPost: readable, toPost: readable },
            { toPostId: postId, toPost: readable, fromPost: readable },
          ],
        },
        select: LINK_SELECT,
        orderBy: [{ kind: "asc" }, { createdAt: "desc" }],
        take: LINK_ROW_LIMIT,
      }),
    ],
    { concurrency: 2 },
  );

  return {
    resources: Array.sort(Array.map(resourceRows, toResource), byResourceStrength),
    linkedPosts: pipe(
      linkRows,
      Array.map((row) => toLinkEntry(postId, row)),
      Array.sort(byLinkStrength),
      Array.dedupeWith((left, right) => left.postId === right.postId),
      Array.take(EXECUTION_LINKED_POST_LIMIT),
      Array.map(toLinkedPost),
    ),
  } satisfies ExecutionBriefOptions;
});

export const EXECUTION_LEDGER_KINDS = EXECUTION_RESOURCE_KINDS;

export type ExecutionLedgerEntryKind = (typeof EXECUTION_LEDGER_KINDS)[number];

export interface ExecutionLedgerEntry {
  readonly kind: ExecutionLedgerEntryKind;
  readonly provider: string | null;
  readonly title: string;
  readonly url: string | null;
  readonly state: string | null;
  readonly status: string | null;
  readonly gone: boolean;
  readonly author: string | null;
  readonly description: string | null;
  readonly relationship: ExecutionResourceRelationship | ExecutionLinkRelationship;
  readonly reason: string | null;
}

export const executionLedgerEntries = ({
  linkedPosts,
  resources,
}: ExecutionBriefOptions): ReadonlyArray<ExecutionLedgerEntry> => [
  ...resources,
  ...Array.map(linkedPosts, (post) => ({
    kind: "conversation" as const,
    provider: null,
    title: post.title,
    url: post.permalink,
    state: null,
    status: null,
    gone: false,
    author: null,
    description: null,
    relationship: post.relationship,
    reason: post.reason,
  })),
];

export interface ExecutionBriefContextOptions {
  readonly initiatedFromPostId: string | null | undefined;
  readonly purpose: AgentConversationPurpose;
  readonly user: ActivitySession;
}

export const executionBriefContext = Effect.fn("ai.executionResources.briefContext")(
  function* ({ initiatedFromPostId, purpose, user }: ExecutionBriefContextOptions) {
    const originPost = Option.fromNullable(purpose === "execute" ? initiatedFromPostId : null);

    if (Option.isNone(originPost)) return "";

    const ledger = yield* loadExecutionResources({ postId: originPost.value, user });
    const section = executionBriefSection(ledger);

    return section === "" ? "" : `\n\n${section}`;
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Could not gather the execution resources ledger", cause).pipe(Effect.as("")),
  ),
);
