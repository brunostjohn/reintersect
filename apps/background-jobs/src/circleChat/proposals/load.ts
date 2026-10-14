import type { StatusSet } from "@reintersect/chat-structuring/contract";
import { DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_STATUS_PROPOSALS_MAX } from "@reintersect/zero/mutations";
import { Array, Effect, Option } from "effect";
import { CARD_SELECT, toConversationCard } from "#circleChat/load/cards";
import { loadPeople, referencedPeople } from "#circleChat/load/people";

export const PROPOSAL_CARD_LIMIT = 40;

type StatusEntry = StatusSet["statuses"][number];

export const loadProposalContext = Effect.fn("circleChat.proposals.load")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;

  const [rows, statuses] = yield* Effect.all(
    [
      db.conversationCard.findMany({
        where: { teamId, post: { mergedIntoPostId: null } },
        orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
        take: PROPOSAL_CARD_LIMIT,
        select: CARD_SELECT,
      }),
      db.circleStatus.findMany({
        where: { teamId, state: { not: "removed" } },
        orderBy: [{ position: "asc" }, { id: "asc" }],
        select: { id: true, label: true, phase: true, state: true, position: true },
      }),
    ],
    { concurrency: 2 },
  );
  const cards = Array.map(Array.reverse(rows), (row) => toConversationCard(row).card);
  const people = yield* loadPeople({ rows: [], ids: referencedPeople({ messages: [], cards }) });
  const pending = Array.filter(statuses, ({ state }) => state === "proposed").length;
  const statusSet: StatusSet = {
    statuses: Array.appendAll(
      Array.map(DEFAULT_STATUS_SET.statuses, (status): StatusEntry => status),
      Array.filterMap(statuses, ({ id, label, phase, state }) =>
        state === "active" ? Option.some({ id, label, phase }) : Option.none(),
      ),
    ),
  };

  return {
    cards,
    people,
    statusSet,
    takenLabels: [
      ...Array.map(DEFAULT_STATUS_SET.statuses, ({ label }) => label),
      ...Array.map(statuses, ({ label }) => label),
    ],
    slots: Math.max(0, CIRCLE_STATUS_PROPOSALS_MAX - pending),
    nextPosition: Array.reduce(statuses, 0, (next, { position }) => Math.max(next, position + 1)),
  };
});
