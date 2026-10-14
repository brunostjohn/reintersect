import type { InstanceContext } from "./messages";
import type { CardOp, LabelOp } from "./types";
import { isEventKind, type ScriptCorrection } from "@reintersect/chat-structuring/script";
import { Array, Match, Option } from "effect";
import { messageDbId, visibleEvents } from "./messages";

interface CorrectionOps {
  readonly labelOps: ReadonlyArray<LabelOp>;
  readonly cardOps: ReadonlyArray<CardOp>;
}

const NONE: CorrectionOps = { labelOps: [], cardOps: [] };

const memberOf = (context: InstanceContext, personId: string) =>
  Option.map(Option.fromNullable(context.instance.cast[personId]), ({ memberId }) => memberId);

const correctionOps =
  (context: InstanceContext) =>
  ({ atMs: relativeMs, actorId, correction }: ScriptCorrection): CorrectionOps => {
    const atMs = context.instance.startMs + relativeMs;
    const actorMemberId = Option.getOrNull(memberOf(context, actorId));

    return Match.value(correction).pipe(
      Match.discriminatorsExhaustive("action")({
        move: ({ messageId, to }): CorrectionOps => ({
          ...NONE,
          labelOps: [
            {
              kind: "move",
              atMs,
              messageId: messageDbId(context, messageId),
              target: Option.some(to),
            },
          ],
        }),
        unfile: ({ messageId }): CorrectionOps => ({
          ...NONE,
          labelOps: [
            {
              kind: "move",
              atMs,
              messageId: messageDbId(context, messageId),
              target: Option.none(),
            },
          ],
        }),
        split: ({ messageId, into }): CorrectionOps => ({
          ...NONE,
          labelOps: [{ kind: "split", atMs, messageId: messageDbId(context, messageId), into }],
        }),
        merge: ({ conversation, into }): CorrectionOps => ({
          ...NONE,
          labelOps: [{ kind: "merge", atMs, from: conversation, into }],
        }),
        rename: ({ conversation, title }): CorrectionOps => ({
          ...NONE,
          cardOps: [{ kind: "rename", key: conversation, atMs, title }],
        }),
        status: ({ conversation, phase, waitingOn }): CorrectionOps => ({
          ...NONE,
          cardOps: [
            {
              kind: "phase",
              key: conversation,
              atMs,
              toPhase: phase,
              source: "person",
              actorMemberId,
              evidenceAt: atMs,
              why: null,
              waitingOnMemberIds: Array.getSomes(
                Array.map(waitingOn, (personId) => memberOf(context, personId)),
              ),
              changeId: context.id(`override:${conversation}:${relativeMs}`),
            },
          ],
        }),
        confirmAgreed: ({ conversation }): CorrectionOps => ({
          ...NONE,
          cardOps: [
            {
              kind: "decision",
              key: conversation,
              atMs,
              decisionId: context.id(`decision:${conversation}:${relativeMs}`),
              title: "",
              actorMemberId,
            },
          ],
        }),
        dismissAgreed: ({ conversation }): CorrectionOps =>
          actorMemberId === null
            ? NONE
            : {
                ...NONE,
                cardOps: [{ kind: "dismiss", key: conversation, atMs, memberId: actorMemberId }],
              },
      }),
    );
  };

export const correctionsFor = (context: InstanceContext) => {
  const ops = Array.map(
    Array.filter(visibleEvents(context), isEventKind("correction")),
    correctionOps(context),
  );

  return {
    labelOps: Array.flatMap(ops, ({ labelOps }) => labelOps),
    cardOps: Array.flatMap(ops, ({ cardOps }) => cardOps),
  };
};

export const scriptDecisionOps = (context: InstanceContext) =>
  Array.map(
    Array.filter(visibleEvents(context), isEventKind("decision")),
    (decision): CardOp => ({
      kind: "decision",
      key: decision.conversation,
      atMs: context.instance.startMs + decision.atMs,
      decisionId: context.id(`decision:${decision.decisionId}`),
      title: decision.title,
      actorMemberId: null,
    }),
  );
