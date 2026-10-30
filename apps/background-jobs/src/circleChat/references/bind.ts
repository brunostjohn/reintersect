import type { Prisma } from "@reintersect/database";
import { FetchHttpClient } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { enqueueIntegrationReferenceEvents } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { ensureConnectorResources } from "#memory/connectorResourceFetch";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { scheduleMentionWriteBacks } from "#memory/mentionWriteBacks";
import { extractReferences, settleReferences } from "#memory/referenceExtraction";
import { afterPostReferencesBound } from "#memory/referenceOccurrences";
import { CHAT_MESSAGE_REFERENCES_JOB } from "./job.ts";

const REPLY_SOURCE = "reply";

const CANONICAL_LINK_CONCURRENCY = 2;

const CHAT_MESSAGE_SELECT = {
  content: true,
  createdAt: true,
  postId: true,
  teamId: true,
  author: { select: { memberId: true } },
  chatArchiveMessage: { select: { id: true } },
  team: { select: { orgId: true } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type ChatMessageRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof CHAT_MESSAGE_SELECT;
}>;

const unfiledChatMessage = ({
  author,
  chatArchiveMessage,
  content,
  createdAt,
  postId,
  team,
  teamId,
}: ChatMessageRow) =>
  postId === null && team !== null && teamId !== null
    ? Option.some({
        authorMemberId: author.memberId,
        content,
        createdAt,
        imported: chatArchiveMessage !== null,
        organizationId: team.orgId,
        teamId,
      })
    : Option.none();

interface ProvidedReference {
  readonly externalRef: string;
  readonly provider: string;
}

const integrationOccurrences = (messageId: string, rows: ReadonlyArray<ProvidedReference>) =>
  Array.filterMap(rows, ({ externalRef, provider }) =>
    Option.liftPredicate({ externalRef, replyId: messageId }, () => provider === "Integration"),
  );

interface SyncMessageContextsOptions {
  readonly messageId: string;
  readonly blockRefs: ReadonlyArray<string>;
}

const syncMessageContexts = Effect.fn("circleChat.references.contexts")(function* ({
  messageId,
  blockRefs,
}: SyncMessageContextsOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ConnectorScheduling;

  yield* Effect.forEach(
    blockRefs,
    (externalRef) =>
      scheduling.scheduleReferenceContext({ commentId: messageId, externalRef, postId: null }),
    { discard: true },
  );
  yield* db.referenceContext.deleteMany({
    where: { commentId: messageId, externalRef: { notIn: [...blockRefs] } },
  });
});

export const bindChatMessageReferences = Effect.fn("circleChat.references.bind")(function* (
  messageId: string,
) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment
    .findUnique({ where: { id: messageId }, select: CHAT_MESSAGE_SELECT })
    .pipe(Effect.map((row) => Option.flatMap(Option.fromNullable(row), unfiledChatMessage)));

  if (Option.isNone(message)) return 0;

  const { authorMemberId, content, createdAt, imported, organizationId, teamId } = message.value;
  const extracted = extractReferences({ appOrigins: [appUrl], documents: [content] });
  const canonical = yield* Effect.forEach(
    extracted,
    (reference) =>
      ensureConnectorResources({ links: [reference.link], organizationId }).pipe(
        Effect.map((links) => Option.map(Array.head(links), (link) => ({ ...reference, link }))),
      ),
    { concurrency: CANONICAL_LINK_CONCURRENCY },
  ).pipe(Effect.map(Array.getSomes), Effect.provide(FetchHttpClient.layer));
  const references = settleReferences(canonical);
  const kept = HashSet.fromIterable(Array.map(references, ({ link }) => link.externalRef));
  const dated = imported ? { createdAt } : {};

  const { added, gone } = yield* db.$transaction(
    Effect.gen(function* () {
      const previous = yield* db.referenceOccurrence.findMany({
        where: { sourceKind: REPLY_SOURCE, sourceId: messageId },
        select: { id: true, externalRef: true, provider: true },
      });

      yield* Effect.forEach(
        references,
        ({ form, link, position }) =>
          db.referenceOccurrence.upsert({
            where: {
              sourceKind_sourceId_externalRef: {
                sourceKind: REPLY_SOURCE,
                sourceId: messageId,
                externalRef: link.externalRef,
              },
            },
            create: {
              organizationId,
              provider: link.provider,
              externalRef: link.externalRef,
              sourceKind: REPLY_SOURCE,
              sourceId: messageId,
              replyId: messageId,
              teamId,
              authorMemberId,
              form,
              position,
              ...dated,
            },
            update: { provider: link.provider, teamId, authorMemberId, form, position, ...dated },
          }),
        { discard: true },
      );

      const storedRefs = HashSet.fromIterable(
        Array.map(previous, ({ externalRef }) => externalRef),
      );
      const fresh = pipe(
        references,
        Array.filter(({ link }) => !HashSet.has(storedRefs, link.externalRef)),
        Array.map(({ link }) => ({ externalRef: link.externalRef, provider: link.provider })),
      );
      const removed = Array.filter(previous, ({ externalRef }) => !HashSet.has(kept, externalRef));

      yield* db.referenceOccurrence.deleteMany({
        where: { id: { in: Array.map(removed, ({ id }) => id) }, replyId: messageId },
      });
      yield* enqueueIntegrationReferenceEvents({
        organizationId,
        circleId: teamId,
        conversationId: null,
        created: integrationOccurrences(messageId, fresh),
        removed: integrationOccurrences(messageId, removed),
      }).pipe(Effect.unless(() => imported));

      return { added: fresh, gone: removed };
    }),
  );

  const changed = [
    ...added,
    ...Array.map(gone, ({ externalRef, provider }) => ({ externalRef, provider })),
  ];

  yield* Effect.annotateCurrentSpan({
    "circle_chat.team_id": teamId,
    "reference.imported": imported,
    "reference.occurrences": references.length,
    "reference.occurrences.changed": changed.length,
  });
  yield* afterPostReferencesBound({
    externalRefs: pipe(
      changed,
      Array.filter(({ provider }) => provider === "Web"),
      Array.map(({ externalRef }) => externalRef),
      Array.dedupe,
    ),
    organizationId,
  });

  if (!imported) {
    const extrasOn = yield* memoryExtrasOn({ job: CHAT_MESSAGE_REFERENCES_JOB, organizationId });

    yield* scheduleMentionWriteBacks({ changed, organizationId }).pipe(Effect.when(() => extrasOn));
  }

  yield* syncMessageContexts({
    messageId,
    blockRefs: pipe(
      references,
      Array.filter(({ form }) => form === "block"),
      Array.map(({ link }) => link.externalRef),
    ),
  });

  return references.length;
});
