import type { AppMessageActionOutcomeSchema } from "@reintersect/backend/client";
import type { IntegrationMessageActionResult } from "./integrationMessageActionContext";
import { m } from "@reintersect/copy/messages";
import { Match, Option } from "effect";

export type IntegrationMessageActionOutcome = typeof AppMessageActionOutcomeSchema.Type;

export type IntegrationMessageActionFailureReason = Extract<
  IntegrationMessageActionOutcome,
  { readonly status: "failed" }
>["reason"];

const failureText = (reason: IntegrationMessageActionFailureReason, app: string) =>
  Match.value(reason).pipe(
    Match.when("missing", () => m.integration_blocks_message_action_missing({ app })),
    Match.when("unavailable", () => m.integration_blocks_message_action_unavailable({ app })),
    Match.when("invalid", () => m.integration_blocks_message_action_invalid({ app })),
    Match.orElse(() => m.integration_blocks_message_action_failed({ app })),
  );

export const messageActionErrorToastOf = (
  { invocationId, outcome }: IntegrationMessageActionResult,
  app: string,
) =>
  Option.fromNullable(outcome).pipe(
    Option.filter(() => invocationId === undefined),
    Option.flatMap((found) =>
      found.status === "failed" ? Option.some(failureText(found.reason, app)) : Option.none(),
    ),
  );
