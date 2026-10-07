import {
  ConnectViewNotOnRosterError,
  ConnectViewSignInRequiredError,
} from "@reintersect/effect/errors";
import { ConnectChatProviderSchema, ConnectViewSessionSchema } from "@reintersect/effect/schema";
import { constantTimeEquals } from "@reintersect/effect/utils";
import { Duration, Effect, Match, Option, Schema } from "effect";
import { takeOneTime } from "#connect/oneTimeStore";

const STATE_PARAM_SEPARATOR = ".";

const StateParamSchema = Schema.Tuple(
  Schema.NonEmptyString,
  Schema.NonEmptyString,
  Schema.NonEmptyString,
);

interface ViewSignInStateParam {
  readonly id: string;
  readonly connectionId: string;
  readonly key: string;
}

export const formatViewSignInState = ({ id, connectionId, key }: ViewSignInStateParam) =>
  [id, connectionId, key].join(STATE_PARAM_SEPARATOR);

export const parseViewSignInState = (state: string) =>
  Option.map(
    Schema.decodeUnknownOption(StateParamSchema)(state.split(STATE_PARAM_SEPARATOR)),
    ([id, connectionId, key]) => ({ id, connectionId, key }) satisfies ViewSignInStateParam,
  );

export const viewSignInStateStore = {
  name: "view-sign-in-state",
  schema: Schema.Struct({
    connectionId: Schema.String,
    key: Schema.String,
    provider: ConnectChatProviderSchema,
    nonce: Schema.String,
    binding: Schema.String,
  }),
  ttl: Duration.minutes(10),
};

export const viewHandoffStore = {
  name: "view-sign-in-handoff",
  schema: Schema.Struct({
    binding: Schema.String,
    outcome: Schema.Union(
      Schema.TaggedStruct("granted", { session: ConnectViewSessionSchema }),
      Schema.TaggedStruct("not_member", { displayName: Schema.String }),
    ),
  }),
  ttl: Duration.minutes(2),
};

export interface RedeemViewHandoffOptions {
  readonly handoff: string;
  readonly binding: string;
}

export const redeemViewHandoff = Effect.fn("connect.viewAuth.redeemHandoff")(function* ({
  handoff,
  binding,
}: RedeemViewHandoffOptions) {
  const stored = yield* takeOneTime({ store: viewHandoffStore, id: handoff });
  const bound = yield* Option.filter(stored, (value) =>
    constantTimeEquals(value.binding, binding),
  ).pipe(Effect.catchTag("NoSuchElementException", () => new ConnectViewSignInRequiredError()));

  return yield* Match.value(bound.outcome).pipe(
    Match.tagsExhaustive({
      granted: ({ session }) => Effect.succeed(session),
      not_member: ({ displayName }) =>
        Effect.fail(new ConnectViewNotOnRosterError({ displayName })),
    }),
  );
});
