import type { AppBuilderAccessOptions } from "./types";
import { agentHarnessesEnabled } from "@reintersect/effect/services";
import { Effect } from "effect";
import { INTEGRATIONS_FLAG } from "#ai/tools/integrations/index";
import { evaluateOrganizationFlag } from "#memory/flag";

export const appBuilderEnabled = Effect.fn("ai.appBuilder.enabled")(function* ({
  user,
  agentKind,
  codingSandbox,
}: AppBuilderAccessOptions) {
  if (!codingSandbox) return false;

  const agentAllowed = yield* Effect.if(agentKind === "reintersect", {
    onTrue: () => Effect.succeed(true),
    onFalse: () => agentHarnessesEnabled({ orgId: user.orgId, userId: user.userId }),
  });

  if (!agentAllowed) return false;

  return yield* evaluateOrganizationFlag({
    flag: INTEGRATIONS_FLAG,
    organizationId: user.orgId,
    userId: user.userId,
  });
});
