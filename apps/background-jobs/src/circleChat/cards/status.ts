import type {
  StatusChange,
  StatusEvidence,
  StatusState,
} from "@reintersect/chat-structuring/status";
import type { ConversationStatusCause } from "@reintersect/effect/schema/circleChat";
import type { MachinePhaseChange } from "@reintersect/zero/mutations";
import type { CardState } from "#circleChat/cards/types";
import { createId } from "@paralleldrive/cuid2";
import { applyStatusEvidence } from "@reintersect/chat-structuring/status";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { WHY_MAX_CHARACTERS } from "#circleChat/constants";

export const statusStateOf = (state: CardState): StatusState => ({
  phase: state.phase,
  waitingOn: state.waitingOn,
  setBy: state.phaseSource,
  setAtMs: state.phaseChangedAtMs,
  lastActivityAtMs: state.lastMessageAtMs,
  openWork: [],
  decided: state.decided,
  agreed: state.phase === "agreed",
  resumePhase: "discussing",
  saidInChat: false,
  cause: { _tag: "Opened", atMs: state.createdAtMs },
});

export const loadDoingSaidInChat = Effect.fn("circleChat.cards.doingSaidInChat")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const entry = yield* db.conversationStatusChange.findFirst({
    where: {
      postId,
      toPhase: "doing",
      OR: [{ fromPhase: null }, { fromPhase: { not: "doing" } }],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { cause: true },
  });

  return Option.exists(Option.fromNullable(entry), ({ cause }) => cause === "model");
});

export const statusChangeFor = (state: CardState, evidence: StatusEvidence) =>
  applyStatusEvidence(statusStateOf(state), evidence).change;

export const isRoomWait = ({ to, waitingOn }: Pick<StatusChange, "to" | "waitingOn">) =>
  to === "waiting" && waitingOn.length === 0;

export const whyText = (text: string) =>
  Option.liftPredicate(
    Array.join(Array.take(Array.fromIterable(text.trim()), WHY_MAX_CHARACTERS), ""),
    (why) => why !== "",
  );

export type PhaseChangeProvenance = NonNullable<MachinePhaseChange["provenance"]>;

export interface MachinePhaseChangeOptions {
  readonly postId: string;
  readonly change: StatusChange;
  readonly cause: ConversationStatusCause;
  readonly provenance: Option.Option<PhaseChangeProvenance>;
  readonly evidenceAtMs: number;
  readonly circleStatusId: Option.Option<string>;
  readonly why: Option.Option<string>;
  readonly whyMessageId: Option.Option<string>;
  readonly evidenceMessageIds: ReadonlyArray<string>;
  readonly external?: boolean;
}

export const machinePhaseChange = ({
  postId,
  change,
  cause,
  provenance,
  evidenceAtMs,
  circleStatusId,
  why,
  whyMessageId,
  evidenceMessageIds,
  external = false,
}: MachinePhaseChangeOptions): MachinePhaseChange => ({
  postId,
  phase: change.to,
  circleStatusId: Option.getOrUndefined(circleStatusId),
  changeId: createId(),
  evidenceAt: evidenceAtMs,
  cause,
  why: Option.getOrNull(why),
  whyMessageId: Option.getOrNull(whyMessageId),
  evidenceMessageIds,
  waitingOnMemberIds: change.waitingOn,
  waitingOnRoom: !external && isRoomWait(change),
  provenance: Option.getOrUndefined(provenance),
});
