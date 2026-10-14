import type { ChannelKindEvidence } from "@reintersect/chat-import/channelKind";
import { ChannelKindEvidenceSchema } from "@reintersect/chat-import/channelKind";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option, Schema } from "effect";

export interface ChannelKindEvidenceRow extends ChannelKindEvidence {
  readonly sourceChannelId: string;
}

export const NO_KIND_EVIDENCE: ChannelKindEvidence = { postingRestricted: null, shape: null };

export const decodeKindEvidence = (stored: unknown) =>
  Option.getOrElse(
    Schema.decodeUnknownOption(ChannelKindEvidenceSchema)(stored),
    () => NO_KIND_EVIDENCE,
  );

interface WriteKindEvidenceOptions {
  readonly importId: string;
  readonly evidence: ReadonlyArray<ChannelKindEvidenceRow>;
}

export const writeKindEvidence = Effect.fn("chatImport.writeKindEvidence")(function* ({
  importId,
  evidence,
}: WriteKindEvidenceOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.kind_evidence_channels": evidence.length,
  });

  if (Array.isEmptyReadonlyArray(evidence)) return 0;

  return yield* db.$executeRaw(Prisma.sql`
    UPDATE "ChatImportChannel" AS c
    SET "kindEvidence" =
        COALESCE(c."kindEvidence", ${JSON.stringify(NO_KIND_EVIDENCE)}::jsonb)
        || jsonb_strip_nulls(v.evidence::jsonb),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM unnest(
      ${Array.map(evidence, ({ sourceChannelId }) => sourceChannelId)}::text[],
      ${Array.map(evidence, ({ postingRestricted, shape }) =>
        JSON.stringify({ postingRestricted, shape }),
      )}::text[]
    ) AS v(source_channel_id, evidence)
    WHERE c."importId" = ${importId} AND c."sourceChannelId" = v.source_channel_id
  `);
});
