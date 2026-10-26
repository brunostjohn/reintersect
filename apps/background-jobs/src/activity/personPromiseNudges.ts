import { activitySubjectKey } from "@reintersect/effect/schema";
import { Effect, Option } from "effect";
import { settleActivityRequests } from "#activity/settleRows";

interface PersonPromisePlace {
  readonly id: string;
  readonly callId: string | null;
  readonly postId: string | null;
}

const personPromiseRequestPrefix = (personPromiseId: string) => `personPromise:${personPromiseId}:`;

interface PersonPromiseNudgeIdentityOptions {
  readonly personPromiseId: string;
  readonly overdueAt: number;
}

export const personPromiseNudgeIdentity = ({
  personPromiseId,
  overdueAt,
}: PersonPromiseNudgeIdentityOptions) =>
  `${personPromiseRequestPrefix(personPromiseId)}${overdueAt}`;

export const personPromiseSubject = ({ callId, postId }: Omit<PersonPromisePlace, "id">) =>
  Option.orElse(
    Option.map(Option.fromNullable(callId), (id) => ({ kind: "call" as const, id })),
    () => Option.map(Option.fromNullable(postId), (id) => ({ kind: "conversation" as const, id })),
  );

export const settlePersonPromiseNudges = Effect.fn("activity.personPromiseNudges.settle")(
  function* (promises: ReadonlyArray<PersonPromisePlace>) {
    yield* Effect.forEach(
      promises,
      (promise) =>
        Option.match(personPromiseSubject(promise), {
          onNone: () => Effect.void,
          onSome: ({ kind, id }) =>
            settleActivityRequests({
              subjectKeys: [activitySubjectKey(kind, id)],
              settles: (request) =>
                request.identity.startsWith(personPromiseRequestPrefix(promise.id)),
            }),
        }),
      { discard: true },
    );
  },
);
