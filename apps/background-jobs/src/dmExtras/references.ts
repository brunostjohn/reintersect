import { FetchHttpClient } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashSet, Option } from "effect";
import { ensureConnectorResources } from "#memory/connectorResourceFetch";
import { extractReferences, settleReferences } from "#memory/referenceExtraction";

const DIRECT_MESSAGE_SOURCE = "direct_message";

const CANONICAL_LINK_CONCURRENCY = 2;

export const bindDirectMessageReferences = Effect.fn("dmExtras.references.bind")(function* (
  messageId: string,
) {
  const db = yield* PrismaService;

  const message = yield* db.memberChatMessage
    .findUnique({
      where: { id: messageId },
      select: {
        kind: true,
        content: true,
        createdAt: true,
        fromMemberId: true,
        fromMember: { select: { organizationId: true } },
        chatImportDirectMessage: { select: { id: true } },
      },
    })
    .pipe(
      Effect.map((row) =>
        Option.filter(Option.fromNullable(row), ({ kind }) => kind === "message"),
      ),
    );

  if (Option.isNone(message)) return 0;

  const { chatImportDirectMessage, content, createdAt, fromMemberId, fromMember } = message.value;
  const { organizationId } = fromMember;
  const extracted = extractReferences({
    appOrigins: [appUrl],
    documents: [content],
  });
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
  const imported = chatImportDirectMessage !== null;
  const dated = imported ? { createdAt } : {};

  const removed = yield* db.$transaction(
    Effect.gen(function* () {
      const stored = yield* db.referenceOccurrence.findMany({
        where: { sourceKind: DIRECT_MESSAGE_SOURCE, sourceId: messageId },
        select: { id: true, externalRef: true },
      });

      yield* Effect.forEach(
        references,
        ({ form, link, position }) =>
          db.referenceOccurrence.upsert({
            where: {
              sourceKind_sourceId_externalRef: {
                sourceKind: DIRECT_MESSAGE_SOURCE,
                sourceId: messageId,
                externalRef: link.externalRef,
              },
            },
            create: {
              organizationId,
              provider: link.provider,
              externalRef: link.externalRef,
              sourceKind: DIRECT_MESSAGE_SOURCE,
              sourceId: messageId,
              directMessageId: messageId,
              authorMemberId: fromMemberId,
              form,
              position,
              ...dated,
            },
            update: {
              provider: link.provider,
              authorMemberId: fromMemberId,
              form,
              position,
              ...dated,
            },
          }),
        { discard: true },
      );

      const gone = Array.filter(stored, ({ externalRef }) => !HashSet.has(kept, externalRef));

      yield* db.referenceOccurrence.deleteMany({
        where: { id: { in: Array.map(gone, ({ id }) => id) }, directMessageId: messageId },
      });

      return gone.length;
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "reference.imported": imported,
    "reference.occurrences": references.length,
    "reference.occurrences.removed": removed,
  });

  return references.length;
});
