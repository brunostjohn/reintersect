import type { ConversationType, ModelProvider } from "@reintersect/database/browser";
import {
  AGENT_CAPABILITIES,
  type AgentCapabilities,
  conversationTypeAllowsProvider,
} from "@reintersect/effect/schema";
import { Effect } from "effect";
import { NotAllowedException } from "#effect/errors";

interface GuardAgentModelOptions {
  readonly conversationType: ConversationType;
  readonly modelProvider: ModelProvider;
}

export const guardAgentModel = ({ conversationType, modelProvider }: GuardAgentModelOptions) =>
  Effect.if(conversationTypeAllowsProvider(conversationType, modelProvider), {
    onTrue: () => Effect.void,
    onFalse: () =>
      new NotAllowedException({
        message: `A ${conversationType} conversation cannot run ${modelProvider} models.`,
      }),
  });

interface GuardCapabilityOptions {
  readonly conversationType: ConversationType;
  readonly capability: keyof AgentCapabilities;
}

export const guardCapability = ({ conversationType, capability }: GuardCapabilityOptions) =>
  Effect.if(AGENT_CAPABILITIES[conversationType][capability], {
    onTrue: () => Effect.void,
    onFalse: () =>
      new NotAllowedException({
        message: `A ${conversationType} conversation does not support ${capability}.`,
      }),
  });

interface GuardAgentLockOptions {
  readonly conversationType: ConversationType;
  readonly requested: ConversationType | undefined;
}

export const guardAgentLock = ({ conversationType, requested }: GuardAgentLockOptions) =>
  Effect.if(requested === undefined || requested === conversationType, {
    onTrue: () => Effect.void,
    onFalse: () =>
      new NotAllowedException({
        message: `This conversation is locked to ${conversationType} and cannot switch to ${requested}.`,
      }),
  });
