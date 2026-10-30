import type { Prisma } from "@reintersect/database";
import type { ConnectorResourceLink } from "@reintersect/effect/schema";
import type { MessageReferences } from "#memory/referenceExtraction";
import { FetchHttpClient } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { isIntegrationProvider, reintersectPostRef } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { scheduleBoundWorkStarted } from "#circleChat/status/work";
import { referenceContextHostKey } from "#exports/memorySync";
import {
  BIND_POST_RESOURCES_JOB,
  BindPostResourcesDefinition,
} from "#jobDefinitions/bindPostResources";
import { implementJob } from "#lib/jobs/index";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { ensureConnectorResources } from "#memory/connectorResourceFetch";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { type BoundResourceRef, scheduleMentionWriteBacks } from "#memory/mentionWriteBacks";
import { canonicalMessageReferences, extractMessageReferences } from "#memory/referenceExtraction";
import {
  afterPostReferencesBound,
  type HistoricalSources,
  loadHistoricalOnlyRefs,
  pruneReferenceContexts,
  replacePostOccurrences,
} from "#memory/referenceOccurrences";

const CANONICAL_LINK_CONCURRENCY = 2;

interface CanonicalLinksOptions {
  readonly links: ReadonlyArray<ConnectorResourceLink>;
  readonly organizationId: string;
}

const canonicalLinks = Effect.fn("jobs.bindPostResources.canonicalLinks")(function* ({
  links,
  organizationId,
}: CanonicalLinksOptions) {
  const resolved = yield* Effect.forEach(
    links,
    (link) =>
      ensureConnectorResources({ links: [link], organizationId }).pipe(
        Effect.map(Array.map((canonical) => [link.externalRef, canonical] as const)),
      ),
    { concurrency: CANONICAL_LINK_CONCURRENCY },
  );

  return HashMap.fromIterable(Array.flatten(resolved));
});

interface SyncPostResourcesOptions {
  readonly messages: ReadonlyArray<MessageReferences>;
  readonly organizationId: string;
  readonly postId: string;
}

const syncPostResources = Effect.fn("jobs.bindPostResources.postResources")(function* ({
  messages,
  organizationId,
  postId,
}: SyncPostResourcesOptions) {
  const db = yield* PrismaService;

  const selfRef = reintersectPostRef(postId);
  const ledgered = pipe(
    Array.flatMap(messages, ({ references }) => references),
    Array.filter(({ form, link }) => form !== "link" || isIntegrationProvider(link.provider)),
    Array.filter(({ link }) => link.externalRef !== selfRef),
  );
  const carried = Array.filter(ledgered, ({ form }) => form !== "link");
  const bound = pipe(
    ledgered,
    Array.map(({ link }) => link),
    Array.dedupeWith((left, right) => left.externalRef === right.externalRef),
  );
  const boundRefs = Array.map(bound, ({ externalRef }) => externalRef);
  const carriedRefs = Array.dedupe(Array.map(carried, ({ link }) => link.externalRef));
  const existing = yield* db.postResource.findMany({
    where: { postId },
    select: { externalRef: true, provider: true, boundBy: true },
  });
  const existingRefs = Array.map(existing, ({ externalRef }) => externalRef);

  yield* Effect.forEach(
    bound,
    ({ externalRef, provider }) => {
      const nodeTitle = pipe(
        Array.findFirst(carried, (reference) =>
          reference.link.externalRef === externalRef
            ? Option.fromNullable(reference.nodeTitle)
            : Option.none(),
        ),
        Option.getOrNull,
      );

      return db.postResource.upsert({
        where: { postId_externalRef: { postId, externalRef } },
        create: { organizationId, postId, provider, externalRef, boundBy: "post", nodeTitle },
        update: { nodeTitle },
      });
    },
    { discard: true },
  );
  yield* db.postResource.deleteMany({
    where: { postId, boundBy: "post", externalRef: { notIn: boundRefs } },
  });
  yield* db.postResource.updateMany({
    where: { postId, externalRef: { notIn: carriedRefs }, nodeTitle: { not: null } },
    data: { nodeTitle: null },
  });

  yield* Effect.annotateCurrentSpan("reference.post_resources", bound.length);

  const [added, kept] = Array.partition(bound, ({ externalRef }) =>
    Array.contains(existingRefs, externalRef),
  );

  return {
    added,
    kept,
    removed: Array.filter(
      existing,
      ({ boundBy, externalRef }) => boundBy === "post" && !Array.contains(boundRefs, externalRef),
    ),
  };
});

interface PostResourceChanges {
  readonly added: ReadonlyArray<BoundResourceRef>;
  readonly kept: ReadonlyArray<BoundResourceRef>;
  readonly removed: ReadonlyArray<BoundResourceRef>;
}

interface LiveChangesOptions {
  readonly changes: PostResourceChanges;
  readonly historicalAt: HistoricalSources;
  readonly historicalOnly: HashSet.HashSet<string>;
  readonly messages: ReadonlyArray<MessageReferences>;
}

const liveChanges = ({ changes, historicalAt, historicalOnly, messages }: LiveChangesOptions) => {
  const carriedLive = HashSet.fromIterable(
    pipe(
      messages,
      Array.filter(({ sourceId }) => !HashMap.has(historicalAt, sourceId)),
      Array.flatMap(({ references }) => Array.map(references, ({ link }) => link.externalRef)),
    ),
  );

  return [
    ...Array.filter(changes.added, ({ externalRef }) => HashSet.has(carriedLive, externalRef)),
    ...Array.filter(
      changes.kept,
      ({ externalRef }) =>
        HashSet.has(carriedLive, externalRef) && HashSet.has(historicalOnly, externalRef),
    ),
    ...Array.filter(
      changes.removed,
      ({ externalRef }) => !HashSet.has(historicalOnly, externalRef),
    ),
  ];
};

const AUTHOR_MEMBER_SELECT = { select: { memberId: true } } satisfies Prisma.ActorDefaultArgs;

const ARCHIVED_SELECT = { select: { id: true } } satisfies Prisma.ChatArchiveMessageDefaultArgs;

const BOUND_POST_SELECT = {
  author: AUTHOR_MEMBER_SELECT,
  chatArchiveMessage: ARCHIVED_SELECT,
  content: true,
  createdAt: true,
  teamId: true,
  title: true,
  comments: {
    where: PUBLISHED_COMMENT,
    select: {
      author: AUTHOR_MEMBER_SELECT,
      chatArchiveMessage: ARCHIVED_SELECT,
      content: true,
      createdAt: true,
      id: true,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  },
  team: { select: { orgId: true } },
} satisfies Prisma.TeamMessageBoardPostSelect;

export const BindPostResources = implementJob(BindPostResourcesDefinition, {
  run: Effect.fn("jobs.bindPostResources")(function* ({ postId }) {
    const db = yield* PrismaService;
    const scheduling = yield* ConnectorScheduling;

    const loaded = yield* db.teamMessageBoardPost
      .findUnique({ where: { id: postId }, select: BOUND_POST_SELECT })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(loaded)) return;

    const post = loaded.value;
    const organizationId = post.team.orgId;
    const appOrigins = [appUrl];

    const extracted = [
      extractMessageReferences({
        appOrigins,
        authorMemberId: post.author.memberId,
        documents: [post.title, post.content],
        sourceId: postId,
        sourceKind: "post",
      }),
      ...Array.map(post.comments, ({ author, content, id }) =>
        extractMessageReferences({
          appOrigins,
          authorMemberId: author.memberId,
          documents: [content],
          sourceId: id,
          sourceKind: "reply",
        }),
      ),
    ];
    const canonical = yield* canonicalLinks({
      links: pipe(
        Array.flatMap(extracted, ({ references }) => Array.map(references, ({ link }) => link)),
        Array.dedupeWith((left, right) => left.externalRef === right.externalRef),
      ),
      organizationId,
    }).pipe(Effect.provide(FetchHttpClient.layer));
    const messages = Array.map(extracted, (message) =>
      canonicalMessageReferences({ canonical, message }),
    );
    const forms = Array.flatMap(messages, ({ references }) =>
      Array.map(references, ({ form }) => form),
    );
    const historicalAt = HashMap.fromIterable(
      Array.filterMap(
        [
          { chatArchiveMessage: post.chatArchiveMessage, createdAt: post.createdAt, id: postId },
          ...post.comments,
        ],
        ({ chatArchiveMessage, createdAt, id }) =>
          Option.map(Option.fromNullable(chatArchiveMessage), () => [id, createdAt] as const),
      ),
    );
    const historicalOnly = yield* loadHistoricalOnlyRefs({ postId, historicalAt });

    yield* Effect.annotateCurrentSpan({
      "post.team_id": post.teamId,
      "reference.messages": messages.length,
      "reference.links": Array.filter(forms, (form) => form === "link").length,
      "reference.chips": Array.filter(forms, (form) => form === "chip").length,
      "reference.blocks": Array.filter(forms, (form) => form === "block").length,
      "reference.historical_sources": HashMap.size(historicalAt),
    });

    const changes = yield* syncPostResources({ messages, organizationId, postId });
    const changed = liveChanges({ changes, historicalAt, historicalOnly, messages });

    yield* Effect.annotateCurrentSpan("reference.post_resources.live_changes", changed.length);
    yield* scheduleBoundWorkStarted({
      organizationId,
      postId,
      externalRefs: Array.map(changed, ({ externalRef }) => externalRef),
    });

    const { blocks, changedWebRefs } = yield* replacePostOccurrences({
      messages,
      organizationId,
      postId,
      teamId: post.teamId,
      historicalAt,
    });

    yield* Effect.forEach(
      blocks,
      ({ commentId, externalRef }) =>
        scheduling.scheduleReferenceContext({ commentId, externalRef, postId }),
      { discard: true },
    );
    yield* pruneReferenceContexts({
      blocks,
      postId,
      hostKeys: Array.map(messages, ({ sourceId, sourceKind }) =>
        referenceContextHostKey(sourceKind === "post" ? null : sourceId),
      ),
    });
    yield* afterPostReferencesBound({ externalRefs: changedWebRefs, organizationId });

    const extrasOn = yield* memoryExtrasOn({ job: BIND_POST_RESOURCES_JOB, organizationId });

    yield* scheduleMentionWriteBacks({ changed, organizationId }).pipe(Effect.when(() => extrasOn));
  }),
});
