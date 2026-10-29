import type { UnitGate } from "#stories/access/types";
import type { StoryEvidenceRef } from "#stories/jobs/types";
import type { StoryEvidenceRefKind } from "#stories/purge/types";
import type { CurrentRefGatesOptions, RefGate } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import {
  agentChatStoryGate,
  memberStoryGate,
  pairStoryGate,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Option } from "effect";
import {
  gateOfConversation,
  loadAgentChatGates,
  loadCallGates,
  loadConversationGates,
  loadUngatedCircleIds,
} from "#stories/access/gateOf";
import { idsOfKind } from "#stories/purge/refs";
import { inRefChunks, mapInRefChunks } from "./chunks.ts";

export const evidenceRefKey = ({ kind, id }: StoryEvidenceRef) => `${kind}:${id}`;

const sameGate = (gate: StoryGate): RefGate => ({ gate, target: gate });

const chatGate = (agentConversationId: string) => (gate: StoryGate) => ({
  gate,
  target: agentChatStoryGate(agentConversationId),
});

const gateIn = (gates: HashMap.HashMap<string, UnitGate>, id: string) =>
  Option.flatten(HashMap.get(gates, id));

interface RefEntryOptions {
  readonly kind: StoryEvidenceRefKind;
  readonly id: string;
  readonly gate: Option.Option<RefGate>;
}

const refEntry = ({ kind, id, gate }: RefEntryOptions) =>
  Option.map(gate, (current) => [evidenceRefKey({ kind, id }), current] as const);

export const currentRefGates = Effect.fn("stories.regate.refGates")(function* ({
  organizationId,
  refs,
}: CurrentRefGatesOptions) {
  const db = yield* PrismaService;

  const decisions = yield* inRefChunks(idsOfKind(refs, "decision"), (ids) =>
    db.teamMessageBoardPostDecision.findMany({
      where: { id: { in: [...ids] }, post: { team: { orgId: organizationId } } },
      select: { id: true, postId: true },
    }),
  );
  const messages = yield* inRefChunks(idsOfKind(refs, "chatMessage"), (ids) =>
    db.teamMessageBoardPostComment.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, teamId: true, post: { select: { teamId: true } } },
    }),
  );
  const answers = yield* inRefChunks(idsOfKind(refs, "agentMessage"), (ids) =>
    db.memberAgentConversationAssistantMessage.findMany({
      where: { id: { in: [...ids] }, conversation: { organizationId } },
      select: { id: true, conversationId: true },
    }),
  );
  const events = yield* inRefChunks(idsOfKind(refs, "agentMessage"), (ids) =>
    db.memberAgentConversationEvent.findMany({
      where: { id: { in: [...ids] }, conversation: { organizationId } },
      select: { id: true, conversationId: true },
    }),
  );
  const dms = yield* inRefChunks(idsOfKind(refs, "dmMessage"), (ids) =>
    db.memberChatMessage.findMany({
      where: { id: { in: [...ids] }, fromMember: { organizationId } },
      select: { id: true, fromMemberId: true, toMemberId: true },
    }),
  );
  const sessions = yield* inRefChunks(idsOfKind(refs, "codingSession"), (ids) =>
    db.agentCodingSession.findMany({
      where: { id: { in: [...ids] }, organizationId },
      select: { id: true, memberId: true },
    }),
  );

  const messageTeams = Array.filterMap(messages, ({ id, teamId, post }) =>
    Option.map(Option.fromNullable(teamId ?? post?.teamId), (team) => ({ id, teamId: team })),
  );
  const agentMessages = [...answers, ...events];

  const posts = yield* mapInRefChunks(
    [...idsOfKind(refs, "conversation"), ...Array.map(decisions, ({ postId }) => postId)],
    (ids) => loadConversationGates({ organizationId, ids }),
  );
  const calls = yield* mapInRefChunks(idsOfKind(refs, "call"), (ids) =>
    loadCallGates({ organizationId, ids }),
  );
  const chats = yield* mapInRefChunks(
    [
      ...idsOfKind(refs, "agentChat"),
      ...Array.map(agentMessages, ({ conversationId }) => conversationId),
    ],
    (ids) => loadAgentChatGates({ organizationId, ids }),
  );
  const ungated = yield* loadUngatedCircleIds({
    organizationId,
    teamIds: Array.dedupe(Array.map(messageTeams, ({ teamId }) => teamId)),
  });

  const entries = Array.getSomes([
    ...Array.map(idsOfKind(refs, "conversation"), (id) =>
      refEntry({ kind: "conversation", id, gate: Option.map(gateIn(posts, id), sameGate) }),
    ),
    ...Array.map(decisions, ({ id, postId }) =>
      refEntry({ kind: "decision", id, gate: Option.map(gateIn(posts, postId), sameGate) }),
    ),
    ...Array.map(messageTeams, ({ id, teamId }) =>
      refEntry({
        kind: "chatMessage",
        id,
        gate: Option.map(gateOfConversation({ teamId }, ungated), sameGate),
      }),
    ),
    ...Array.map(idsOfKind(refs, "call"), (id) =>
      refEntry({ kind: "call", id, gate: Option.map(gateIn(calls, id), sameGate) }),
    ),
    ...Array.map(idsOfKind(refs, "agentChat"), (id) =>
      refEntry({ kind: "agentChat", id, gate: Option.map(gateIn(chats, id), chatGate(id)) }),
    ),
    ...Array.map(agentMessages, ({ id, conversationId }) =>
      refEntry({
        kind: "agentMessage",
        id,
        gate: Option.map(gateIn(chats, conversationId), chatGate(conversationId)),
      }),
    ),
    ...Array.map(dms, ({ id, fromMemberId, toMemberId }) =>
      refEntry({
        kind: "dmMessage",
        id,
        gate: Option.some(sameGate(pairStoryGate(fromMemberId, toMemberId))),
      }),
    ),
    ...Array.map(sessions, ({ id, memberId }) =>
      refEntry({
        kind: "codingSession",
        id,
        gate: Option.some(sameGate(memberStoryGate(memberId))),
      }),
    ),
  ]);

  yield* Effect.annotateCurrentSpan({
    "stories.regate.ref_gates_asked": refs.length,
    "stories.regate.ref_gates_gated": entries.length,
  });

  return HashMap.fromIterable(entries);
});
