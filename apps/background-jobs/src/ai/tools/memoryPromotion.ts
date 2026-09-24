import type { MemoryKind } from "@reintersect/agent-memory";
import { SUBJECT_ROLE_MEMORY_KINDS } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";
import { formatDisplayName, withSafeToolFailure } from "#ai/tools/lib";
import { activeCircleWhere } from "#services/reintersectSearch/access";

export const PROMOTE_CIRCLE_LIMIT = 5;

const SHARED_SHAPED_KINDS = [
  "profile",
  "decision",
  "knowledge",
] as const satisfies ReadonlyArray<MemoryKind>;

const PERSON_STANDING_PHRASES = [
  "owns",
  "own",
  "owner",
  "ownership",
  "maintains",
  "maintainer",
  "on call",
  "on-call",
  "reviews",
  "reviewer",
  "approves",
  "signs off",
  "responsible for",
  "in charge of",
  "point of contact",
  "decision maker",
  "looks after",
  "takes over",
  "leads",
  "runs",
  "manages",
  "handles",
] as const;

const TEAM_SHAPED_PHRASES = [
  "we decided",
  "we agreed",
  "the team decided",
  "the team agreed",
  "decided to",
  "agreed to",
  "the team",
  "the workspace",
  "everyone here",
  "the convention",
  "the policy",
  "the standard",
  "the process",
  "the runbook",
  "the release",
  "the deploy",
] as const;

const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/gu;

const phrasePattern = (phrases: ReadonlyArray<string>) =>
  new RegExp(
    `(?<!\\p{L})(?:${phrases.map((phrase) => phrase.replace(REGEX_SPECIAL, "\\$&")).join("|")})(?!\\p{L})`,
    "u",
  );

const PERSON_STANDING_PATTERN = phrasePattern(PERSON_STANDING_PHRASES);

const TEAM_SHAPED_PATTERN = phrasePattern(TEAM_SHAPED_PHRASES);

const WHITESPACE_RUN = /\s+/gu;

const normalized = (text: string) => text.toLowerCase().replace(WHITESPACE_RUN, " ").trim();

export interface MemoryShapeOptions {
  readonly kind: MemoryKind;
  readonly text: string;
}

export const statesPersonStanding = ({ kind, text }: MemoryShapeOptions) =>
  Array.contains(SUBJECT_ROLE_MEMORY_KINDS, kind) && PERSON_STANDING_PATTERN.test(normalized(text));

export const sharedShapedMemory = ({ kind, text }: MemoryShapeOptions) =>
  Array.contains(SHARED_SHAPED_KINDS, kind) &&
  (PERSON_STANDING_PATTERN.test(normalized(text)) || TEAM_SHAPED_PATTERN.test(normalized(text)));

const MEMBER_FIRST_NAME_MIN_CHARS = 2;

export const namesPerson = (text: string, displayName: string) => {
  const full = normalized(displayName);

  if (full.length === 0) return false;

  const haystack = normalized(text);
  const [first = ""] = full.split(" ");

  if (phrasePattern([full]).test(haystack)) return true;

  return first.length >= MEMBER_FIRST_NAME_MIN_CHARS && phrasePattern([first]).test(haystack);
};

export const helpedMemberName = Effect.fn("ai.memoryPromotion.helpedMemberName")(function* () {
  const user = yield* CurrentUser;
  const db = yield* PrismaService;

  return yield* db.member
    .findFirst({
      where: { id: user.memberId, organizationId: user.orgId },
      select: { user: { select: { name: true, firstName: true, lastName: true } } },
    })
    .pipe(
      Effect.map((member) => Option.fromNullable(member && formatDisplayName(member.user))),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not read the helped member's name for a memory subject", {
          cause,
        }).pipe(Effect.as(Option.none<string>())),
      ),
    );
});

export const memberCircleOptions = Effect.fn("ai.memoryPromotion.memberCircleOptions")(
  function* () {
    const user = yield* CurrentUser;
    const db = yield* PrismaService;

    const circles = yield* withSafeToolFailure(
      db.team.findMany({
        where: activeCircleWhere(user),
        select: { id: true, name: true },
        orderBy: { name: "asc" },
        take: PROMOTE_CIRCLE_LIMIT,
      }),
    );

    return Array.map(circles, ({ id, name }) => ({ id, name }));
  },
);

export const PromotableOffer = Schema.Struct({
  memoryId: Schema.String,
  suggestedScope: Schema.Literal("circle", "workspace"),
  circles: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
});

export interface MemberCircleOption {
  readonly id: string;
  readonly name: string;
}

export interface PromotableOfferOptions {
  readonly circles: ReadonlyArray<MemberCircleOption>;
  readonly memoryId: string;
}

export const promotableOffer = ({ circles, memoryId }: PromotableOfferOptions) =>
  ({
    memoryId,
    suggestedScope: circles.length === 1 ? "circle" : "workspace",
    circles,
  }) satisfies typeof PromotableOffer.Type;
