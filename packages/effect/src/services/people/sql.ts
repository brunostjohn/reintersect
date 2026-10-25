import type { PersonMergeCandidate } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Order, Schema } from "effect";

const NAME_CANDIDATES_MAX = 20;

const UTC_NOW = Prisma.raw(`(now() AT TIME ZONE 'UTC')`);

export const LockedPersonRows = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    organizationId: Schema.String,
    kind: Schema.Literal("member", "external"),
    memberId: Schema.NullOr(Schema.String),
    mergedIntoId: Schema.NullOr(Schema.String),
  }),
);

export const NameCandidateRows = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    kind: Schema.Literal("member", "external"),
    email: Schema.NullOr(Schema.String),
    domain: Schema.NullOr(Schema.String),
    sharedCircle: Schema.Boolean,
  }),
);

export const lockPersonsSql = (ids: ReadonlyArray<string>) => Prisma.sql`
  SELECT person."id", person."organizationId", person."kind"::text AS "kind", person."memberId",
    person."mergedIntoId"
  FROM "Person" AS person
  WHERE person."id" = ANY(${Array.sort(ids, Order.string)}::text[])
  ORDER BY person."id"
  FOR UPDATE
`;

interface RepointOptions {
  readonly sourceId: string;
  readonly targetId: string;
}

export const repointExternalWaitsSql = ({ sourceId, targetId }: RepointOptions) => Prisma.sql`
  UPDATE "ConversationExternalWait" AS wait
  SET "personId" = ${targetId}, "updatedAt" = ${UTC_NOW}
  WHERE wait."personId" = ${sourceId}
    AND NOT EXISTS (
      SELECT 1 FROM "ConversationExternalWait" AS kept
      WHERE kept."postId" = wait."postId"
        AND kept."personId" = ${targetId}
        AND kept."sourceRef" = wait."sourceRef"
    )
`;

export const repointPromiseCounterpartsSql = ({ sourceId, targetId }: RepointOptions) => Prisma.sql`
  UPDATE "MemberPromisePersonCounterpart" AS counterpart
  SET "personId" = ${targetId}
  WHERE counterpart."personId" = ${sourceId}
    AND NOT EXISTS (
      SELECT 1 FROM "MemberPromisePersonCounterpart" AS kept
      WHERE kept."promiseId" = counterpart."promiseId" AND kept."personId" = ${targetId}
    )
`;

const circlesOf = (person: Prisma.Sql) => Prisma.sql`
  SELECT call."teamId" FROM "CallParticipant" AS participant
  JOIN "Call" AS call ON call."id" = participant."callId"
  WHERE participant."personId" = ${person} AND call."teamId" IS NOT NULL
  UNION
  SELECT memo."teamId" FROM "VoiceMemoSpeaker" AS speaker
  JOIN "VoiceMemo" AS memo ON memo."id" = speaker."memoId"
  WHERE speaker."personId" = ${person} AND memo."teamId" IS NOT NULL
  UNION
  SELECT contact."teamId" FROM "CallCounterpartContact" AS contact
  WHERE contact."personId" = ${person}
  UNION
  SELECT wait."teamId" FROM "ConversationExternalWait" AS wait WHERE wait."personId" = ${person}
  UNION
  SELECT seat."teamId" FROM "TeamMember" AS seat
  JOIN "Person" AS owner ON owner."memberId" = seat."memberId"
  WHERE owner."id" = ${person}
`;

interface NameCandidatesSqlOptions {
  readonly organizationId: string;
  readonly personId: string;
  readonly normalizedName: string;
}

export const nameCandidatesSql = ({
  organizationId,
  personId,
  normalizedName,
}: NameCandidatesSqlOptions) => Prisma.sql`
  SELECT candidate."id", candidate."kind"::text AS "kind", candidate."email", candidate."domain",
    EXISTS (
      SELECT 1 FROM (${circlesOf(Prisma.sql`${personId}`)}) AS mine("teamId")
      JOIN (${circlesOf(Prisma.raw(`candidate."id"`))}) AS theirs("teamId")
        ON theirs."teamId" = mine."teamId"
    ) AS "sharedCircle"
  FROM "Person" AS candidate
  WHERE candidate."organizationId" = ${organizationId}
    AND candidate."normalizedName" = ${normalizedName}
    AND candidate."id" <> ${personId}
    AND candidate."mergedIntoId" IS NULL
  ORDER BY candidate."id"
  LIMIT ${NAME_CANDIDATES_MAX}
`;

interface UpsertSuggestionsSqlOptions {
  readonly organizationId: string;
  readonly personId: string;
  readonly candidates: ReadonlyArray<PersonMergeCandidate>;
}

const orderedPair = (left: string, right: string) =>
  left < right ? ([left, right] as const) : ([right, left] as const);

export const upsertSuggestionsSql = ({
  organizationId,
  personId,
  candidates,
}: UpsertSuggestionsSqlOptions) => {
  const pairs = Array.map(candidates, (candidate) => orderedPair(personId, candidate.personId));

  return Prisma.sql`
    INSERT INTO "PersonMergeSuggestion" (
      "id", "organizationId", "personAId", "personBId", "reason", "score"
    )
    SELECT suggestion."id", ${organizationId}, suggestion."personAId", suggestion."personBId",
      suggestion."reason"::"PersonMergeReason", suggestion."score"
    FROM unnest(
      ${Array.map(candidates, () => createId())}::text[],
      ${Array.map(pairs, ([personAId]) => personAId)}::text[],
      ${Array.map(pairs, ([, personBId]) => personBId)}::text[],
      ${Array.map(candidates, ({ reason }) => reason)}::text[],
      ${Array.map(candidates, ({ score }) => score)}::float8[]
    ) AS suggestion("id", "personAId", "personBId", "reason", "score")
    ON CONFLICT ("personAId", "personBId") DO UPDATE
    SET "reason" = EXCLUDED."reason", "score" = EXCLUDED."score"
    WHERE "PersonMergeSuggestion"."dismissedAt" IS NULL
      AND EXCLUDED."score" > "PersonMergeSuggestion"."score"
  `;
};
