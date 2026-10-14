import type { ScriptCorrection } from "#script/index";
import type { CircleScript, CircleState, LabelEntry } from "./types.ts";
import { Array, Match, Option } from "effect";
import { changeOf, goldIndex } from "./labels.ts";

const PERSON_CONFIDENCE = 1;

interface Relabel {
  readonly ids: ReadonlyArray<string>;
  readonly conversation: Option.Option<string>;
}

const labelled = (labels: ReadonlyMap<string, LabelEntry>, conversation: string) =>
  Array.filterMap(Array.fromIterable(labels), ([id, entry]) =>
    Option.contains(entry.conversation, conversation) ? Option.some(id) : Option.none(),
  );

export interface CorrectionOptions {
  readonly circle: CircleScript;
  readonly state: CircleState;
  readonly correction: ScriptCorrection;
}

const relabelsFor = ({ circle, state, correction }: CorrectionOptions) => {
  const index = goldIndex(circle, state.labels);
  const { order } = circle;
  const currentOf = (messageId: string) =>
    Option.flatMap(
      Option.fromNullable(state.labels.get(messageId)),
      ({ conversation }) => conversation,
    );

  return Match.value(correction.correction).pipe(
    Match.discriminatorsExhaustive("action")({
      move: ({ messageId, to }): ReadonlyArray<Relabel> => [
        { ids: [messageId], conversation: Option.some(index.predictedFor(to)) },
      ],
      unfile: ({ messageId }): ReadonlyArray<Relabel> => [
        { ids: [messageId], conversation: Option.none() },
      ],
      merge: ({ conversation, into }): ReadonlyArray<Relabel> => {
        const from = index.predictedFor(conversation);
        const target = index.predictedFor(into);

        return from === target
          ? []
          : [{ ids: labelled(state.labels, from), conversation: Option.some(target) }];
      },
      split: ({ messageId, into }): ReadonlyArray<Relabel> =>
        Option.match(currentOf(messageId), {
          onNone: () => [{ ids: [messageId], conversation: Option.some(`p:${into}`) }],
          onSome: (current) => {
            const mapped = index.predictedFor(into);
            const target = mapped === current ? `p:${into}` : mapped;
            const splitAt = order.get(messageId) ?? 0;

            return [
              {
                ids: Array.filter(
                  labelled(state.labels, current),
                  (id) => (order.get(id) ?? -1) >= splitAt,
                ),
                conversation: Option.some(target),
              },
            ];
          },
        }),
      rename: () => [],
      status: () => [],
      confirmAgreed: () => [],
      dismissAgreed: () => [],
    }),
  );
};

export const applyCorrection = (options: CorrectionOptions): CircleState => {
  const { state, correction } = options;
  const relabels = relabelsFor(options);
  const updates = Array.flatMap(relabels, ({ ids, conversation }) =>
    Array.map(ids, (id) => {
      const arrivedAtMs = Option.match(Option.fromNullable(state.labels.get(id)), {
        onNone: () => correction.atMs,
        onSome: (existing) => existing.arrivedAtMs,
      });
      const entry: LabelEntry = {
        conversation,
        confidence: PERSON_CONFIDENCE,
        provisional: false,
        pinned: true,
        overridable: false,
        arrivedAtMs,
      };

      return [id, entry] as const;
    }),
  );

  return {
    ...state,
    corrected: state.corrected + 1,
    labels: new Map([...state.labels, ...updates]),
    changes: [
      ...state.changes,
      ...Array.map(updates, ([messageId, entry]) =>
        changeOf({
          messageId,
          atMs: correction.atMs,
          source: "person",
          entry,
          origin: `person:${correction.correction.action}`,
        }),
      ),
    ],
  };
};

export interface CorrectionCircleOptions {
  readonly conversations: ReadonlyMap<string, string>;
  readonly messages: ReadonlyMap<string, string>;
  readonly correction: ScriptCorrection;
}

export const correctionCircle = ({
  conversations,
  messages,
  correction,
}: CorrectionCircleOptions) =>
  Match.value(correction.correction).pipe(
    Match.discriminatorsExhaustive("action")({
      move: ({ messageId }) => messages.get(messageId),
      unfile: ({ messageId }) => messages.get(messageId),
      split: ({ messageId }) => messages.get(messageId),
      merge: ({ conversation }) => conversations.get(conversation),
      rename: ({ conversation }) => conversations.get(conversation),
      status: ({ conversation }) => conversations.get(conversation),
      confirmAgreed: ({ conversation }) => conversations.get(conversation),
      dismissAgreed: ({ conversation }) => conversations.get(conversation),
    }),
    Option.fromNullable,
  );
