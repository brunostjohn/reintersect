import type { InstanceContext, PlannedMessage } from "./messages";
import type { CardOp, OpenedConversation, PhaseOp, PlacementOp, UpdateOp } from "./types";
import { SMALLTALK } from "@reintersect/chat-structuring/contract";
import {
  type DraftResolver,
  type FakeStructuringEvent,
  fakeStructure,
  foldStructuringDraft,
  type StructuringDraft,
} from "@reintersect/chat-structuring/fake";
import { STRONG_PROPOSAL_MIN } from "@reintersect/chat-structuring/status";
import { Array, HashMap, Option, pipe } from "effect";
import { PANE_REPLY_PERCENT } from "./calibration";
import { hashKey } from "./ids";
import { untilMs } from "./messages";

const WEAK_SCORE = 0.35;
const WEAK_SHARE = 5;

export const agreedScoreFor = (key: string) =>
  hashKey(key) % WEAK_SHARE === 0
    ? WEAK_SCORE
    : Math.round(STRONG_PROPOSAL_MIN * 100 + (hashKey(`${key}:score`) % 45)) / 100;

export const conversationPostId = (context: InstanceContext, key: string) =>
  context.id(`post:${key}`);

interface ResolverOptions {
  readonly context: InstanceContext;
  readonly messages: ReadonlyArray<PlannedMessage>;
  readonly openedAt: HashMap.HashMap<string, number>;
}

const isPaneReply = (context: InstanceContext, message: PlannedMessage) =>
  Option.isSome(message.memberId) &&
  message.gold !== SMALLTALK &&
  hashKey(`${context.instance.key}:pane:${message.scriptId}`) % 100 < PANE_REPLY_PERCENT;

const resolverFor = ({ context, messages, openedAt }: ResolverOptions): DraftResolver => {
  const byScriptId = HashMap.fromIterable(
    Array.map(messages, (message) => [message.scriptId, message] as const),
  );

  return {
    sent: (scriptId) => Option.map(HashMap.get(byScriptId, scriptId), ({ id }) => id),
    filedOnSend: (scriptId) =>
      pipe(
        HashMap.get(byScriptId, scriptId),
        Option.exists((message) =>
          Option.exists(HashMap.get(openedAt, message.gold), (atMs) =>
            message.pinned
              ? atMs <= message.atMs
              : atMs < message.atMs && isPaneReply(context, message),
          ),
        ),
      ),
    person: (personId) =>
      Option.map(Option.fromNullable(context.instance.cast[personId]), ({ memberId }) => memberId),
    conversationId: (key) => conversationPostId(context, key),
    changeId: (event) => context.id(`change:${event.conversation}:${event.atMs}:${event.phase}`),
    evidenceAt: (event) => context.instance.startMs + event.atMs,
    agreedScore: (event) => agreedScoreFor(event.conversation),
  };
};

const targetKey = (postToKey: HashMap.HashMap<string, string>, conversation: string) => {
  if (conversation === "smalltalk") return Option.none<string>();
  if (conversation.startsWith("new:")) return Option.some(conversation.slice("new:".length));

  return HashMap.get(postToKey, conversation);
};

export const structureEvents = (context: InstanceContext) =>
  Array.filter(
    fakeStructure(context.instance.script, context.instance.seed),
    ({ atMs }) => atMs <= untilMs(context),
  );

export const structureOps = (context: InstanceContext, messages: ReadonlyArray<PlannedMessage>) => {
  const events = structureEvents(context);
  const openedAt = HashMap.fromIterable(
    Array.filterMap(events, (event) =>
      event.kind === "opened"
        ? Option.some([event.conversation, event.atMs] as const)
        : Option.none(),
    ),
  );
  const resolver = resolverFor({ context, messages, openedAt });
  const absolute = (atMs: number) => context.instance.startMs + atMs;

  const step = (state: StructuringDraft, event: FakeStructuringEvent) => {
    const draft = foldStructuringDraft({
      events: [event],
      resolver,
      conversations: state.conversations,
      revisions: state.revisions,
    });
    const postToKey = HashMap.fromIterable(
      Array.map(HashMap.toEntries(draft.conversations), ([key, postId]) => [postId, key] as const),
    );

    return {
      draft,
      placements: Array.map(
        draft.placements,
        ({ messageId, conversation }): PlacementOp => ({
          messageId,
          target: targetKey(postToKey, conversation),
          atMs: absolute(event.atMs),
        }),
      ),
      opened: Array.map(
        draft.newConversations,
        ({ key, postId }): OpenedConversation => ({
          key,
          postId,
          atMs: absolute(event.atMs),
        }),
      ),
      cardOps: Array.appendAll(
        Array.flatMap(draft.cardUpdates, (update): ReadonlyArray<CardOp> => {
          const key = Option.getOrElse(HashMap.get(postToKey, update.postId), () => update.postId);
          const fields: UpdateOp = {
            kind: "update",
            key,
            atMs: absolute(event.atMs),
            titleText: Option.fromNullable(update.titleText),
            whereStands: Option.fromNullable(update.whereStands),
          };

          return update.agreedStatement === undefined
            ? [fields]
            : [
                fields,
                {
                  kind: "agreement",
                  key,
                  atMs: absolute(event.atMs),
                  statement: update.agreedStatement,
                  messageId: update.agreedMessageId ?? null,
                  evidenceMessageIds: update.agreedEvidenceMessageIds ?? [],
                  score: update.agreedProposalScore ?? STRONG_PROPOSAL_MIN,
                },
              ];
        }),
        Array.map(
          draft.phaseChanges,
          (change): PhaseOp => ({
            kind: "phase",
            key: Option.getOrElse(HashMap.get(postToKey, change.postId), () => change.postId),
            atMs: absolute(event.atMs),
            toPhase: change.phase,
            source: "machine",
            actorMemberId: null,
            evidenceAt: change.evidenceAt,
            why: change.why,
            waitingOnMemberIds: change.waitingOnMemberIds,
            changeId: change.changeId,
          }),
        ),
      ),
    };
  };

  const initial = foldStructuringDraft({
    events: [],
    resolver,
    conversations: HashMap.empty(),
    revisions: HashMap.empty(),
  });
  const [, steps] = Array.mapAccum(events, initial, (state, event) => {
    const result = step(state, event);

    return [result.draft, result] as const;
  });

  return {
    placements: Array.flatMap(steps, ({ placements }) => placements),
    opened: Array.flatMap(steps, ({ opened }) => opened),
    cardOps: Array.flatMap(steps, ({ cardOps }) => cardOps),
    filedOnSend: Array.filterMap(messages, (message) =>
      resolver.filedOnSend(message.scriptId) ? Option.some(message.id) : Option.none(),
    ),
  };
};
