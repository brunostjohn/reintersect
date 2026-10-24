import type { Prisma } from "@reintersect/database";
import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
import type { ProactiveLevel } from "#circleChat/proactive/types";
import type { CircleScope } from "#circleChat/types";
import type {
  OverlapIneligibleReason,
  OverlapSideView,
  OverlapSource,
  SourceCard,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Duration, Effect, Either, Option, String } from "effect";
import { openCircle } from "#circleChat/place/circle";
import { loadCalibration } from "#circleChat/proactive/calibration";
import { policyFor } from "#circleChat/proactive/levels";

export const OVERLAP_SOURCE_ACTIVE_WINDOW = Duration.days(3);

export const OVERLAP_SOURCE_MIN_MESSAGES = 3;

export const OVERLAP_SOURCE_MIN_PEOPLE = 2;

const SOURCE_PHASES: ReadonlyArray<ConversationPhase> = ["discussing", "waiting"];

export const OVERLAP_CARD_SELECT = {
  id: true,
  titleText: true,
  whereStands: true,
  createdAt: true,
  team: { select: { name: true, slug: true } },
} satisfies Prisma.ConversationCardSelect;

type OverlapCardRow = Prisma.ConversationCardGetPayload<{ select: typeof OVERLAP_CARD_SELECT }>;

export const sideView = ({ id, titleText, whereStands, team }: OverlapCardRow) =>
  ({
    circleName: team.name,
    title: titleText,
    summary: Option.filter(
      Option.map(Option.fromNullable(whereStands), String.trim),
      String.isNonEmpty,
    ),
    permalink: getConversationPermalink({ origin: appUrl, teamSlug: team.slug, postId: id }),
  }) satisfies OverlapSideView;

const isProactiveLevel = (level: CircleAgentLevel): level is ProactiveLevel =>
  Option.isSome(policyFor(level));

export const overlapCircleReason = (scope: CircleScope) => {
  if (scope.kind !== "chat") return Option.some<OverlapIneligibleReason>("posts_only");
  if (scope.visibility !== "public") return Option.some<OverlapIneligibleReason>("private");
  if (scope.external) return Option.some<OverlapIneligibleReason>("external");
  if (scope.connected) return Option.some<OverlapIneligibleReason>("connected");

  return Option.none<OverlapIneligibleReason>();
};

export const isOverlapCircle = (scope: CircleScope) =>
  Option.isNone(overlapCircleReason(scope)) && isProactiveLevel(scope.level);

export const sourceCardReason = (
  { phase, lastMessageAtMs, authors }: SourceCard,
  nowMs: number,
) => {
  const people = Array.filter(authors, ({ messageCount }) => messageCount > 0);
  const messages = Array.reduce(people, 0, (total, { messageCount }) => total + messageCount);

  if (!Array.contains(SOURCE_PHASES, phase)) return Option.some<OverlapIneligibleReason>("phase");
  if (lastMessageAtMs <= nowMs - Duration.toMillis(OVERLAP_SOURCE_ACTIVE_WINDOW)) {
    return Option.some<OverlapIneligibleReason>("stale");
  }
  if (people.length < OVERLAP_SOURCE_MIN_PEOPLE || messages < OVERLAP_SOURCE_MIN_MESSAGES) {
    return Option.some<OverlapIneligibleReason>("thin");
  }

  return Option.none<OverlapIneligibleReason>();
};

export interface CalibratedLevelOptions {
  readonly scope: CircleScope;
  readonly nowMs: number;
}

export const calibratedLevel = Effect.fn("circleChat.overlap.level")(function* ({
  scope,
  nowMs,
}: CalibratedLevelOptions) {
  const calibration = yield* loadCalibration({ teamId: scope.teamId, nowMs });

  return Option.liftPredicate(calibration.effectiveLevel(scope.level), isProactiveLevel);
});

export interface LoadOverlapSourceOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly nowMs: number;
}

export const loadOverlapSource = Effect.fn("circleChat.overlap.source")(function* ({
  teamId,
  postId,
  nowMs,
}: LoadOverlapSourceOptions) {
  const db = yield* PrismaService;

  const opened = yield* openCircle(teamId, { work: "local" });

  if (Either.isLeft(opened)) return Either.left<OverlapIneligibleReason>(opened.left);

  const scope = opened.right;
  const circleReason = overlapCircleReason(scope);

  if (Option.isSome(circleReason)) return Either.left(circleReason.value);

  const row = yield* db.conversationCard.findFirst({
    where: { id: postId, teamId, post: { mergedIntoPostId: null } },
    select: {
      ...OVERLAP_CARD_SELECT,
      phase: true,
      lastMessageAt: true,
      members: {
        where: { messageCount: { gt: 0 } },
        select: { memberId: true, messageCount: true },
      },
    },
  });

  if (row === null) return Either.left<OverlapIneligibleReason>("missing_card");

  const cardReason = sourceCardReason(
    { phase: row.phase, lastMessageAtMs: row.lastMessageAt.getTime(), authors: row.members },
    nowMs,
  );

  if (Option.isSome(cardReason)) return Either.left(cardReason.value);

  const level = yield* calibratedLevel({ scope, nowMs });

  if (Option.isNone(level)) return Either.left<OverlapIneligibleReason>("mentions");

  const view = sideView(row);

  return Either.right({
    scope,
    level: level.value,
    postId,
    createdAtMs: row.createdAt.getTime(),
    view,
    queryText: Option.match(view.summary, {
      onNone: () => view.title,
      onSome: (summary) => `${view.title} ${summary}`,
    }),
  } satisfies OverlapSource);
});
