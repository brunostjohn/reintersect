import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type {
  ActedMessage,
  AgreementStateOptions,
  SettledAskMark,
  WaitingEvidence,
} from "@reintersect/chat-structuring/status";
import type { OpenPromise, PromiseTarget } from "#dmExtras/promises/prompt";
import type { DmPair, DmPairStateSnapshot } from "./types.ts";
import {
  normalizedText,
  PROMISE_CHANGE,
  PROMISE_NOT_RELEASE,
  PROMISE_RELEASE,
} from "@reintersect/chat-structuring/acts";
import {
  modelText,
  PROMISE_OPEN_MAX,
  PROMISE_TARGETS_MAX,
} from "@reintersect/chat-structuring/contract";
import { ASK_ACTS, actOver, hasAnyAct } from "@reintersect/chat-structuring/status";
import { Array, HashSet, Option, Order, pipe, Record } from "effect";
import { cardTranscript } from "#circleChat/prompts/cards";
import { mayChangePromise, mayReleasePromise } from "#dmExtras/promises/problems";

export const partnerOf = (pair: Pick<DmPair, "memberAId" | "memberBId">, memberId: string) =>
  memberId === pair.memberAId ? pair.memberBId : pair.memberAId;

export const actOverDm = (messages: ReadonlyArray<ChatMessage>, pair: DmPair) =>
  Array.map(actOver(messages), (entry): ActedMessage => {
    const partner = partnerOf(pair, entry.message.authorId);
    const addressed = Array.filter(entry.addressedTo, (memberId) => memberId === partner);

    return {
      ...entry,
      addressedTo:
        Array.isNonEmptyReadonlyArray(addressed) || !hasAnyAct(entry, ASK_ACTS)
          ? addressed
          : [partner],
    };
  });

export const agreementStateOf = (
  state: DmPairStateSnapshot,
  acted: ReadonlyArray<ActedMessage>,
): AgreementStateOptions => ({
  acted,
  state: {
    phase:
      state.agreedMessageId !== null && Option.isNone(state.agreedClearedAtMs)
        ? "agreed"
        : "discussing",
    phaseSource: "machine",
    phaseChangedAtMs: state.agreedAtMs ?? 0,
    agreedMessageId: state.agreedMessageId,
    agreedAtMs: state.agreedAtMs,
  },
  cleared: Option.map(state.agreedClearedAtMs, (atMs) => ({ atMs, evidenceAtMs: atMs })),
});

export const lastAskOf = (state: DmPairStateSnapshot) =>
  Option.zipWith(
    state.settledAskAtMs,
    state.settledHeardThroughMs,
    (atMs, heardThroughMs): SettledAskMark => ({ atMs, heardThroughMs }),
  );

export interface WaitingTransitionsOptions {
  readonly pair: DmPair;
  readonly previous: DmPairStateSnapshot;
  readonly evidence: ReadonlyArray<WaitingEvidence>;
  readonly lastMessage: Option.Option<ChatMessage>;
}

export interface DmWaitingMark {
  readonly memberId: string;
  readonly partnerMemberId: string;
  readonly evidenceMessageId: string;
}

export interface DmDirectClear {
  readonly memberId: string;
  readonly partnerMemberId: string;
}

export const waitingTransitions = ({
  pair,
  previous,
  evidence,
  lastMessage,
}: WaitingTransitionsOptions) => {
  const knownEvidence = HashSet.fromIterable(previous.waitingEvidenceMessageIds);
  const waitingOn = HashSet.fromIterable(Array.map(evidence, ({ personId }) => personId));
  const marks = Array.filterMap(
    evidence,
    ({ personId, messageIds }): Option.Option<DmWaitingMark> => {
      const latest = Array.lastNonEmpty(messageIds);

      return Option.liftPredicate(
        {
          memberId: personId,
          partnerMemberId: partnerOf(pair, personId),
          evidenceMessageId: latest,
        },
        () => !HashSet.has(knownEvidence, latest),
      );
    },
  );
  const clears = pipe(
    lastMessage,
    Option.map(({ authorId }) => ({
      memberId: partnerOf(pair, authorId),
      partnerMemberId: authorId,
    })),
    Option.filter(({ memberId }) => !HashSet.has(waitingOn, memberId)),
    Option.toArray,
  );

  return { marks, clears: clears satisfies ReadonlyArray<DmDirectClear> };
};

export interface PromiseCursor {
  readonly at: Date;
  readonly id: string;
}

const afterCursor = (cursor: Option.Option<PromiseCursor>) => (message: ChatMessage) =>
  Option.match(cursor, {
    onNone: () => true,
    onSome: ({ at, id }) => {
      const atMs = Date.parse(message.createdAt);

      return atMs > at.getTime() || (atMs === at.getTime() && message.id > id);
    },
  });

export const PROMISE_CONTEXT_MESSAGES = 3;

export interface ScopedOpenPromise extends OpenPromise {
  readonly conversationId: string | null;
}

export interface PromiseScope {
  readonly open: ReadonlyArray<ScopedOpenPromise>;
  readonly conversationOf: Readonly<Record<string, string | null>>;
}

export type PromiseChangeGate = "cue" | "open";

export interface PromiseTargetsOptions extends PromiseScope {
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly cursor: Option.Option<PromiseCursor>;
  readonly changeGate: PromiseChangeGate;
}

interface PromiseCandidate {
  readonly target: PromiseTarget;
  readonly said: boolean;
  readonly position: number;
}

const inScopeFor = ({ open, conversationOf }: PromiseScope, message: ChatMessage) => {
  const conversationId = Option.getOrNull(Record.get(conversationOf, message.id));
  const atMs = Date.parse(message.createdAt);

  return Array.filter(
    open,
    (promise) => promise.conversationId === conversationId && Date.parse(promise.saidAt) < atMs,
  );
};

const openFor = (scope: PromiseScope, message: ChatMessage) => {
  const inScope = inScopeFor(scope, message);

  return {
    changeable: Array.filter(inScope, ({ ownerId }) => mayChangePromise(ownerId, message)),
    releasable: Array.filter(inScope, (promise) => mayReleasePromise(promise, message)),
  };
};

const aliasesOf = (promises: ReadonlyArray<OpenPromise>) =>
  Array.map(promises, ({ alias }) => alias);

const newestFirst = Order.reverse(
  Order.mapInput(Order.number, ({ saidAt }: OpenPromise) => Date.parse(saidAt)),
);

const cueText = (message: ChatMessage) => normalizedText(modelText(message));

const releases = (message: ChatMessage) => {
  const text = cueText(message);

  return PROMISE_RELEASE.test(text) && !PROMISE_NOT_RELEASE.test(text);
};

const agreesToRelease = (entry: ActedMessage, context: ReadonlyArray<ChatMessage>) =>
  hasAnyAct(entry, ["acknowledgement", "agreement"]) &&
  Array.some(
    context,
    (earlier) => earlier.authorId !== entry.message.authorId && releases(earlier),
  );

const candidatesOf = ({ acted, cursor, open, conversationOf, changeGate }: PromiseTargetsOptions) =>
  Array.reduce(acted, Array.empty<PromiseCandidate>(), (candidates, entry, position) => {
    const { message } = entry;

    if (!afterCursor(cursor)(message)) return candidates;

    const context = Array.map(
      Array.takeRight(Array.take(acted, position), PROMISE_CONTEXT_MESSAGES),
      (earlier) => earlier.message,
    );
    const { changeable, releasable } = openFor({ open, conversationOf }, message);
    const [own, others] = Array.partition(
      Array.filter(candidates, (candidate) => candidate.said),
      ({ target }) => target.message.authorId !== message.authorId,
    );
    const changes =
      (Array.isNonEmptyReadonlyArray(changeable) || Array.isNonEmptyReadonlyArray(own)) &&
      (PROMISE_CHANGE.test(cueText(message)) || agreesToRelease(entry, context));
    const letsOff =
      (Array.isNonEmptyReadonlyArray(releasable) || Array.isNonEmptyReadonlyArray(others)) &&
      releases(message);
    const said = hasAnyAct(entry, ["commitment"]) || changes || letsOff;
    const gateOpen =
      changeGate === "open" &&
      (Array.isNonEmptyReadonlyArray(changeable) || Array.isNonEmptyReadonlyArray(releasable));

    return said || gateOpen
      ? Array.append(candidates, {
          target: {
            message,
            context,
            canChange: aliasesOf(changeable),
            canRelease: aliasesOf(releasable),
          },
          said,
          position,
        })
      : candidates;
  });

const inOrder = Order.mapInput(Order.number, ({ position }: PromiseCandidate) => position);

const targetOf = ({ target }: PromiseCandidate) => target;

export const promiseTargets = (options: PromiseTargetsOptions): ReadonlyArray<PromiseTarget> => {
  const [gated, said] = Array.partition(candidatesOf(options), (candidate) => candidate.said);

  return pipe(
    [...Array.reverse(said), ...Array.reverse(gated)],
    Array.take(PROMISE_TARGETS_MAX),
    Array.sort(inOrder),
    Array.map(targetOf),
  );
};

export const promiseChunks = (
  options: PromiseTargetsOptions,
): ReadonlyArray<ReadonlyArray<PromiseTarget>> => {
  const [gated, said] = Array.partition(candidatesOf(options), (candidate) => candidate.said);

  return Array.map(Array.chunksOf([...said, ...gated], PROMISE_TARGETS_MAX), (chunk) =>
    Array.map(Array.sort(chunk, inOrder), targetOf),
  );
};

export interface ScopedPromiseTargetsOptions extends PromiseScope {
  readonly targets: ReadonlyArray<PromiseTarget>;
}

export const scopedPromiseTargets = ({
  targets,
  open,
  conversationOf,
}: ScopedPromiseTargetsOptions) => {
  const offered = Array.map(targets, ({ message }) => openFor({ open, conversationOf }, message));
  const openPromises = pipe(
    Array.flatMap(offered, ({ changeable, releasable }) => [...changeable, ...releasable]),
    Array.dedupeWith((left, right) => left.alias === right.alias),
    Array.sort(newestFirst),
    Array.take(PROMISE_OPEN_MAX),
  );
  const kept = (promises: ReadonlyArray<OpenPromise>) =>
    Array.filter(aliasesOf(promises), (alias) =>
      Array.some(openPromises, (promise) => promise.alias === alias),
    );

  return {
    openPromises: Array.map(
      openPromises,
      ({ alias, ownerId, counterpartIds, text, dueAt, saidAt }): OpenPromise => ({
        alias,
        ownerId,
        counterpartIds,
        text,
        dueAt,
        saidAt,
      }),
    ),
    targets: Array.zipWith(
      targets,
      offered,
      (target, { changeable, releasable }): PromiseTarget => ({
        ...target,
        canChange: kept(changeable),
        canRelease: kept(releasable),
      }),
    ),
  };
};

export interface DmSettledPromptInput {
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly people: People;
}

export const dmSettledPrompt = (input: DmSettledPromptInput) =>
  Array.join(
    [
      "You decide whether two people in a direct conversation reached agreement on a proposal.",
      "agreed is true only when the person who did not make the proposal clearly accepts it and nobody pushes back afterwards. A person agreeing with their own proposal never counts.",
      "statement says what was agreed in one plain sentence. evidenceMessageIds lists the proposal and the messages that accept it. confidence is between 0 and 1.",
      "",
      "Messages:",
      cardTranscript(input),
    ],
    "\n",
  );
