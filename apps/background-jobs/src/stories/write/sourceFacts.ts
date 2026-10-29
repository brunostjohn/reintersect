import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, String } from "effect";
import { whenAny } from "#stories/assign/rows";
import { supportedStoryPhases } from "#stories/write/evidence/phase";

export interface LoadSourceFactsOptions {
  readonly organizationId: string;
  readonly sources: ReadonlyArray<Prisma.StorySourceModel>;
}

const idsOf = (
  sources: ReadonlyArray<Prisma.StorySourceModel>,
  pick: (source: Prisma.StorySourceModel) => string | null,
) =>
  Array.dedupe(Array.getSomes(Array.map(sources, (source) => Option.fromNullable(pick(source)))));

export const loadSourceFacts = Effect.fn("stories.write.loadSourceFacts")(function* ({
  organizationId,
  sources,
}: LoadSourceFactsOptions) {
  const db = yield* PrismaService;

  const postIds = idsOf(sources, ({ kind, postId }) => (kind === "conversation" ? postId : null));
  const callIds = idsOf(sources, ({ kind, callId }) => (kind === "call" ? callId : null));
  const decisionIds = idsOf(sources, ({ kind, decisionId }) =>
    kind === "decision" ? decisionId : null,
  );
  const chatIds = idsOf(sources, ({ kind, agentConversationId }) =>
    kind === "agentChat" ? agentConversationId : null,
  );
  const pairs = Array.filterMap(sources, ({ kind, dmMemberAId, dmMemberBId }) =>
    Option.filter(
      Option.all([Option.fromNullable(dmMemberAId), Option.fromNullable(dmMemberBId)]),
      () => kind === "dmWindow",
    ),
  );

  const cards = yield* whenAny(
    postIds,
    db.conversationCard.findMany({
      where: { id: { in: postIds } },
      select: { titleText: true, phase: true },
    }),
  );
  const waitingMembers = yield* whenAny(
    postIds,
    db.conversationMember.findMany({
      where: { postId: { in: postIds }, waitingOn: true },
      select: { memberId: true },
    }),
  );
  const pairStates = yield* whenAny(
    pairs,
    db.dmPairState.findMany({
      where: {
        organizationId,
        OR: Array.flatMap(pairs, ([memberAId, memberBId]) => [
          { memberAId, memberBId },
          { memberAId: memberBId, memberBId: memberAId },
        ]),
      },
      select: { waitingOnMemberIds: true },
    }),
  );
  const calls = yield* whenAny(
    callIds,
    db.call.findMany({ where: { id: { in: callIds }, organizationId }, select: { title: true } }),
  );
  const decisions = yield* whenAny(
    decisionIds,
    db.teamMessageBoardPostDecision.findMany({
      where: { id: { in: decisionIds } },
      select: { titleText: true },
    }),
  );
  const chats = yield* whenAny(
    chatIds,
    db.memberAgentConversation.findMany({
      where: { id: { in: chatIds }, organizationId },
      select: { title: true },
    }),
  );

  return {
    waitingOnCandidates: Array.dedupe([
      ...Array.map(waitingMembers, ({ memberId }) => memberId),
      ...Array.flatMap(pairStates, ({ waitingOnMemberIds }) => waitingOnMemberIds),
    ]),
    sourcePhases: supportedStoryPhases(Array.map(cards, ({ phase }) => phase)),
    sourceTitles: Array.dedupe(
      Array.filter(
        Array.map(
          [
            ...Array.map(cards, ({ titleText }) => titleText),
            ...Array.map(calls, ({ title }) => title ?? ""),
            ...Array.map(decisions, ({ titleText }) => titleText),
            ...Array.map(chats, ({ title }) => title ?? ""),
          ],
          String.trim,
        ),
        String.isNonEmpty,
      ),
    ),
  };
});
