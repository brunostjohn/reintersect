import { Array, Effect, HashMap, Option, Predicate, Record } from "effect";

export const withoutActivitySignals = (module: Record<string, unknown>) =>
  Record.map(module, (value) => (Predicate.isFunction(value) ? () => Effect.succeed([]) : value));

interface RecipientSignal {
  readonly memberId: string;
}

export const everyRecipientNeedsYou = {
  buildNotificationSignals: ({ memberIds }: { readonly memberIds: ReadonlyArray<string> }) =>
    Effect.succeed(
      Option.some(Array.map(memberIds, (memberId): RecipientSignal => ({ memberId }))),
    ),
  recordNotificationSignals: (signals: ReadonlyArray<RecipientSignal>) =>
    Effect.succeed({
      needsYouSubjects: HashMap.fromIterable(
        Array.map(
          signals,
          ({ memberId }) =>
            [
              memberId,
              {
                subjectKey: `test:${memberId}`,
                focus: { _tag: "occurrence" as const, occurrenceKey: `test:${memberId}` },
              },
            ] as const,
        ),
      ),
    }),
};
