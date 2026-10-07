import type { ViewerGateOutcome } from "@reintersect/connect-svelte/types";
import type { ConnectViewGateOutcome } from "@reintersect/effect/schema/connectView";
import type { ViewerQueryOutcome } from "./status";
import { viewerQueryFailure, viewerSignedInAs } from "@reintersect/connect-svelte/failure";
import {
  CONNECT_VIEW_GATE_PARAM,
  ConnectViewGateOutcomeSchema,
} from "@reintersect/effect/schema/connectView";
import { Array, Match, Option, pipe, Schema } from "effect";

export const authGateOutcome = (searchParams: URLSearchParams, signedInAs: Option.Option<string>) =>
  Option.match(
    Schema.decodeUnknownOption(ConnectViewGateOutcomeSchema)(
      searchParams.get(CONNECT_VIEW_GATE_PARAM),
    ),
    {
      onNone: (): ViewerGateOutcome => ({ kind: "signIn" }),
      onSome: Match.type<ConnectViewGateOutcome>().pipe(
        Match.withReturnType<ViewerGateOutcome>(),
        Match.when("not_member", () => ({
          kind: "notMember",
          displayName: Option.getOrNull(signedInAs),
        })),
        Match.when("pending", () => ({ kind: "pending" })),
        Match.when("failed", () => ({ kind: "failed" })),
        Match.exhaustive,
      ),
    },
  );

export const queryGateOutcome = (outcomes: ReadonlyArray<ViewerQueryOutcome>) => {
  const errors = Array.filterMap(outcomes, ({ error }) => Option.fromNullable(error));

  return pipe(
    Array.findFirst(errors, (error) => viewerQueryFailure(error) === "notMember"),
    Option.map(
      (error): ViewerGateOutcome => ({ kind: "notMember", displayName: viewerSignedInAs(error) }),
    ),
    Option.orElse(() =>
      Option.map(
        Array.findFirst(errors, (error) => viewerQueryFailure(error) === "signIn"),
        (): ViewerGateOutcome => ({ kind: "signIn" }),
      ),
    ),
    Option.getOrNull,
  );
};
