import type { Act, StatusPhase } from "#contract/index";
import type {
  InferenceEvidence,
  MessageEvidence,
  OverrideEvidence,
  StatusEvidence,
  WorkEvidence,
} from "./evidence.ts";
import type { StatusProposal, StatusState, StatusTransition } from "./types.ts";
import { Array, Duration, Equivalence, Match, Option, Order } from "effect";
import { ASK_ACTS } from "./acted.ts";
import { QUIET_AFTER } from "./phases.ts";

const sameIds = Array.getEquivalence(Equivalence.string);

const isEventPhase = (phase: StatusPhase) =>
  phase === "decided" || phase === "doing" || phase === "done";

const reopensDone = (act: Act) => act === "question" || act === "proposal";

const REOPENS_AGREEMENT: ReadonlyArray<Act> = ["disagreement", "proposal"];

const reopensAgreement = (acts: ReadonlyArray<Act>) =>
  !Array.contains(acts, "agreement") &&
  Array.some(acts, (act) => Array.contains(REOPENS_AGREEMENT, act));

const asks = (acts: ReadonlyArray<Act>) => Array.some(acts, (act) => Array.contains(ASK_ACTS, act));

const canWait = (phase: StatusPhase) =>
  phase === "discussing" || phase === "waiting" || phase === "agreed";

const proposalOf = ({
  phase,
  waitingOn,
  openWork,
  decided,
  agreed,
}: StatusState): StatusProposal => ({ phase, waitingOn, openWork, decided, agreed });

const withPhase = (proposal: StatusProposal, phase: StatusPhase): StatusProposal => ({
  ...proposal,
  phase,
  waitingOn: phase === "waiting" ? proposal.waitingOn : [],
  agreed: phase === "agreed" || (phase === "waiting" && proposal.agreed),
});

const without = (ids: ReadonlyArray<string>, id: string) =>
  Array.filter(ids, (item) => item !== id);

const settleWaiting = (state: StatusState, personId: string) => {
  if (!Array.contains(state.waitingOn, personId)) return proposalOf(state);

  const waitingOn = without(state.waitingOn, personId);
  const proposal = { ...proposalOf(state), waitingOn };

  return state.phase === "waiting" && waitingOn.length === 0
    ? withPhase(proposal, state.agreed ? "agreed" : "discussing")
    : proposal;
};

const waitOn = (proposal: StatusProposal, people: ReadonlyArray<string>) =>
  canWait(proposal.phase) && Array.isNonEmptyReadonlyArray(people)
    ? withPhase(
        { ...proposal, waitingOn: Array.dedupe([...proposal.waitingOn, ...people]) },
        "waiting",
      )
    : proposal;

const onMessage = (state: StatusState, { authorId, acts, addressedTo }: MessageEvidence) => {
  const settled = settleWaiting(
    { ...state, agreed: state.agreed && !reopensAgreement(acts) },
    authorId,
  );
  const reopens =
    state.phase === "quiet" || (state.phase === "done" && Array.some(acts, reopensDone));
  const opened = reopens ? withPhase(settled, "discussing") : settled;

  return asks(acts)
    ? waitOn(
        opened,
        Array.filter(addressedTo, (personId) => personId !== authorId),
      )
    : opened;
};

const onWork = (state: StatusState, { workId, state: workState }: WorkEvidence) => {
  const remaining = without(state.openWork, workId);
  const proposal = { ...proposalOf(state), openWork: remaining };
  const started = { ...proposal, openWork: [...remaining, workId] };

  if (workState === "started") return withPhase(started, "doing");
  if (remaining.length > 0) return withPhase(proposal, "doing");
  if (workState === "succeeded") return withPhase(proposal, "done");
  if (state.phase !== "doing") return proposal;

  return withPhase(proposal, state.decided ? "decided" : "discussing");
};

const onInference = (state: StatusState, inference: InferenceEvidence) => {
  const blocked = isEventPhase(state.phase) && state.setBy === "machine";
  const incomplete =
    inference.phase === "waiting" && inference.waitingOn.length === 0 && !inference.waitingOnRoom;

  if (blocked || incomplete) return proposalOf(state);

  return withPhase({ ...proposalOf(state), waitingOn: inference.waitingOn }, inference.phase);
};

export const isOverrideAllowed = (state: StatusState, override: OverrideEvidence) =>
  (override.phase !== "decided" || state.decided) &&
  (override.phase !== "waiting" || override.waitingOn.length > 0);

const onOverride = (state: StatusState, override: OverrideEvidence) =>
  isOverrideAllowed(state, override)
    ? withPhase({ ...proposalOf(state), waitingOn: override.waitingOn }, override.phase)
    : proposalOf(state);

const propose = (state: StatusState, evidence: StatusEvidence) =>
  Match.value(evidence).pipe(
    Match.tagsExhaustive({
      Opened: () => proposalOf(state),
      Message: (message) => onMessage(state, message),
      Reaction: ({ actorId }) => settleWaiting(state, actorId),
      Handoff: ({ fromId }) => settleWaiting(state, fromId),
      Work: (work) => onWork(state, work),
      DecisionPublished: () =>
        withPhase(
          { ...proposalOf(state), decided: true },
          state.openWork.length === 0 ? "decided" : "doing",
        ),
      Inference: (inference) => onInference(state, inference),
      Override: (override) => onOverride(state, override),
      Sweep: ({ atMs }) => {
        const idle = atMs - state.lastActivityAtMs >= Duration.toMillis(QUIET_AFTER);
        const sleeps = idle && state.phase !== "doing" && state.phase !== "quiet";

        return sleeps ? withPhase(proposalOf(state), "quiet") : proposalOf(state);
      },
    }),
  );

export const evidenceTimeMs = (evidence: StatusEvidence) =>
  evidence._tag === "Inference" ? evidence.evidenceAtMs : evidence.atMs;

export const byEvidenceTime = Order.mapInput(Order.number, evidenceTimeMs);

const isStale = (state: StatusState, evidence: StatusEvidence) =>
  state.setBy === "person" &&
  evidence._tag !== "Override" &&
  evidence._tag !== "Sweep" &&
  evidenceTimeMs(evidence) <= state.setAtMs;

const countsAsActivity = (evidence: StatusEvidence) =>
  evidence._tag !== "Sweep" && evidence._tag !== "Inference";

export const initialStatus = (atMs: number): StatusState => ({
  phase: "discussing",
  waitingOn: [],
  setBy: "machine",
  setAtMs: atMs,
  lastActivityAtMs: atMs,
  openWork: [],
  decided: false,
  agreed: false,
  cause: { _tag: "Opened", atMs },
});

export const applyStatusEvidence = (
  state: StatusState,
  evidence: StatusEvidence,
): StatusTransition => {
  const lastActivityAtMs = countsAsActivity(evidence)
    ? Math.max(state.lastActivityAtMs, evidence.atMs)
    : state.lastActivityAtMs;
  const proposed = propose(state, evidence);
  const proposal = isStale(state, evidence)
    ? { ...proposed, phase: state.phase, waitingOn: state.waitingOn, agreed: state.agreed }
    : proposed;
  const byPerson = evidence._tag === "Override" && isOverrideAllowed(state, evidence);
  const changed =
    byPerson || proposal.phase !== state.phase || !sameIds(proposal.waitingOn, state.waitingOn);
  const kept = { ...state, ...proposal, lastActivityAtMs };

  if (!changed) return { state: kept, change: Option.none() };

  const setBy = byPerson ? "person" : "machine";

  return {
    state: { ...proposal, lastActivityAtMs, setBy, setAtMs: evidence.atMs, cause: evidence },
    change: Option.some({
      from: state.phase,
      to: proposal.phase,
      waitingOn: proposal.waitingOn,
      setBy,
      cause: evidence,
    }),
  };
};

export const foldStatusEvidence = (
  state: StatusState,
  evidence: ReadonlyArray<StatusEvidence>,
): StatusTransition => {
  const final = Array.reduce(
    evidence,
    state,
    (current, next) => applyStatusEvidence(current, next).state,
  );
  const changed = final.phase !== state.phase || !sameIds(final.waitingOn, state.waitingOn);

  return {
    state: final,
    change: changed
      ? Option.some({
          from: state.phase,
          to: final.phase,
          waitingOn: final.waitingOn,
          setBy: final.setBy,
          cause: final.cause,
        })
      : Option.none(),
  };
};

export const replayStatus = (initial: StatusState, evidence: ReadonlyArray<StatusEvidence>) =>
  Array.scan(evidence, initial, (state, next) => applyStatusEvidence(state, next).state);
