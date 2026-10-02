import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationType, ModelProvider } from "@reintersect/database";
import { getUserContent } from "@reintersect/background-jobs/ai";
import { GenericError } from "@reintersect/effect/errors";
import { guardAgentModel, guardCapability } from "@reintersect/zero/mutations";
import { Effect } from "effect";

export interface GuardChatAgentOptions {
  readonly conversationType: ConversationType;
  readonly modelProvider: ModelProvider;
  readonly message: AgentUIMessage;
}

export const guardChatAgent = Effect.fn("chat.guardAgent")(
  function* ({ conversationType, modelProvider, message }: GuardChatAgentOptions) {
    yield* Effect.all(
      [
        guardCapability({ conversationType, capability: "edit" }),
        guardCapability({ conversationType, capability: "regenerate" }),
      ],
      { discard: true },
    ).pipe(Effect.when(() => getUserContent(message) !== undefined));
    yield* guardAgentModel({ conversationType, modelProvider });
  },
  Effect.catchTag("NotAllowedException", (error) => new GenericError({ message: error.message })),
);
