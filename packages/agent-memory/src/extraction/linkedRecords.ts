import type { MemoryProvenanceInput } from "#schema/provenance";
import type { MemoryLinkedRecordIdentitySchema } from "#source/schemas";
import type { MemoryMessageIdentity, MemoryNewMessageSource } from "#source/types";
import type { MemoryQuoteSupport } from "./invariants";
import { Array, Match, pipe } from "effect";
import { groundQuote, normalizeQuote } from "./grounding";

type MemoryLinkedRecordIdentity = typeof MemoryLinkedRecordIdentitySchema.Type;

const linkedRecordsOf = (identity: MemoryMessageIdentity) =>
  Match.value(identity).pipe(
    Match.when({ kind: "post" }, (entry) => ({
      eventId: `post:${entry.postId}`,
      records: entry.linkedRecords ?? [],
    })),
    Match.when({ kind: "reply" }, (entry) => ({
      eventId: `reply:${entry.replyId}`,
      records: entry.linkedRecords ?? [],
    })),
    Match.orElse(() => ({ eventId: "", records: Array.empty<MemoryLinkedRecordIdentity>() })),
  );

interface LinkedRecordSupportOptions {
  readonly identity: MemoryMessageIdentity;
  readonly message: MemoryNewMessageSource;
  readonly provenance: MemoryProvenanceInput;
  readonly quote: string | null;
}

export const linkedRecordSupport = ({
  identity,
  message,
  provenance,
  quote,
}: LinkedRecordSupportOptions) => {
  const { eventId, records } = linkedRecordsOf(identity);
  const cited =
    quote === null
      ? []
      : Array.filter(records, ({ text }) => groundQuote({ quote, messageText: text }));
  const ownWords = pipe(
    records,
    Array.map(({ text }) => normalizeQuote(text)),
    Array.filter((linked) => linked.length > 0),
    Array.reduce(normalizeQuote(message.text), (text, linked) => text.replaceAll(linked, " ")),
  );

  return {
    provenance: [
      provenance,
      ...Array.map(
        cited,
        (record): MemoryProvenanceInput => ({
          ...provenance,
          source: {
            sourceKind: "connector",
            externalRef: record.externalRef,
            eventId,
            externalUrl: record.externalUrl,
            connectorResourceId: record.connectorResourceId ?? undefined,
          },
        }),
      ),
    ],
    support: {
      inLinkedRecord: Array.isNonEmptyReadonlyArray(cited),
      inOwnWords: quote === null || groundQuote({ quote, messageText: ownWords }),
    } satisfies MemoryQuoteSupport,
  };
};
