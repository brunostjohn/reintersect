import type { Prisma } from "@reintersect/database";
import type {
  ConnectorResourceLink,
  ConnectorResourceProviderValue,
} from "@reintersect/effect/schema";
import type { MessageReferences } from "#memory/referenceExtraction";
import { FetchHttpClient } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import {
  integrationToolkitSlug,
  isIntegrationProvider,
  isWriteBackProvider,
  reintersectPostRef,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { ensureConnectorResources } from "#memory/connectorResourceFetch";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { canonicalMessageReferences, extractMessageReferences } from "#memory/referenceExtraction";
import {
  afterPostReferencesBound,
  pruneReferenceContexts,
  replacePostOccurrences,
} from "#memory/referenceOccurrences";

const BIND_POST_RESOURCES_JOB = "bind-post-resources";

const CANONICAL_LINK_CONCURRENCY = 2;

interface PostResourceRef {
  readonly externalRef: string;
  readonly provider: ConnectorResourceProviderValue;
}

interface ScheduleMentionWriteBacksOptions {
  readonly changed: ReadonlyArray<PostResourceRef>;
  readonly organizationId: string;
}

const scheduleMentionWriteBacks = Effect.fn("jobs.bindPostResources.writeBack")(function* ({
  changed,
  organizationId,
}: ScheduleMentionWriteBacksOptions) {
  const scheduling = yield* ConnectorScheduling;

  yield* Effect.forEach(
    Array.filterMap(changed, ({ externalRef, provider }) =>
      Option.liftPredicate(provider, isIntegrationProvider).pipe(
        Option.filter(isWriteBackProvider),
        Option.map((integration) => ({ externalRef, provider: integration })),
      ),
    ),
    ({ externalRef, provider }) =>
      scheduling
        .scheduleResourceWriteBack({
          externalRef,
          organizationId,
          provider: integrationToolkitSlug(provider),
        })
        .pipe(
          Effect.catchAll((cause) =>
            Effect.logWarning("Could not schedule the mention write-back", {
              cause,
              externalRef,
              organizationId,
            }),
          ),
        ),
    { discard: true },
  );
});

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

  return [
    ...Array.filter(bound, ({ externalRef }) => !Array.contains(existingRefs, externalRef)),
    ...Array.filter(
      existing,
      ({ boundBy, externalRef }) => boundBy === "post" && !Array.contains(boundRefs, externalRef),
    ),
  ];
});

const AUTHOR_MEMBER_SELECT = { select: { memberId: true } } satisfies Prisma.ActorDefaultArgs;

const BOUND_POST_SELECT = {
  author: AUTHOR_MEMBER_SELECT,
  content: true,
  teamId: true,
  title: true,
  comments: {
    select: { author: AUTHOR_MEMBER_SELECT, content: true, id: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  },
  team: { select: { orgId: true } },
} satisfies Prisma.TeamMessageBoardPostSelect;

export const BindPostResources = createJob({
  id: BIND_POST_RESOURCES_JOB,
  payload: Schema.Struct({ postId: Schema.String }),
  concurrency: 4,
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

    yield* Effect.annotateCurrentSpan({
      "post.team_id": post.teamId,
      "reference.messages": messages.length,
      "reference.links": Array.filter(forms, (form) => form === "link").length,
      "reference.chips": Array.filter(forms, (form) => form === "chip").length,
      "reference.blocks": Array.filter(forms, (form) => form === "block").length,
    });

    const changed = yield* syncPostResources({ messages, organizationId, postId });
    const { blocks, changedWebRefs } = yield* replacePostOccurrences({
      messages,
      organizationId,
      postId,
    });

    yield* Effect.forEach(
      blocks,
      ({ commentId, externalRef }) =>
        scheduling.scheduleReferenceContext({ commentId, externalRef, postId }),
      { discard: true },
    );
    yield* pruneReferenceContexts({ blocks, postId });
    yield* afterPostReferencesBound({ externalRefs: changedWebRefs, organizationId });

    const extrasOn = yield* memoryExtrasOn({ job: BIND_POST_RESOURCES_JOB, organizationId });

    yield* scheduleMentionWriteBacks({ changed, organizationId }).pipe(Effect.when(() => extrasOn));
  }),
});
