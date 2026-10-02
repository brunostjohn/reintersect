import { ConversationType, ModelProvider } from "@reintersect/database/browser";
import { Match, Option, Schema } from "effect";

export const ConversationTypeSchema = Schema.Enums(ConversationType);

export const HARNESS_MODEL_PROVIDER = {
  claudeCode: ModelProvider.AnthropicClaudeCode,
  codex: ModelProvider.OpenAICodex,
} as const satisfies Record<Exclude<ConversationType, "reintersect">, ModelProvider>;

export const lockedModelProvider = (conversationType: ConversationType) =>
  Match.value(conversationType).pipe(
    Match.when(ConversationType.reintersect, () => Option.none()),
    Match.orElse((harness) => Option.some(HARNESS_MODEL_PROVIDER[harness])),
  );

export const conversationTypeAllowsProvider = (
  conversationType: ConversationType,
  modelProvider: ModelProvider,
) =>
  Option.match(lockedModelProvider(conversationType), {
    onNone: () => true,
    onSome: (locked) => locked === modelProvider,
  });

export interface AgentCapabilities {
  readonly edit: boolean;
  readonly regenerate: boolean;
  readonly compact: boolean;
  readonly steer: boolean;
  readonly copy: boolean;
  readonly subagents: boolean;
  readonly activity: boolean;
}

export const AGENT_CAPABILITIES = {
  reintersect: {
    edit: true,
    regenerate: true,
    compact: true,
    steer: true,
    copy: true,
    subagents: false,
    activity: true,
  },
  claudeCode: {
    edit: false,
    regenerate: false,
    compact: true,
    steer: true,
    copy: false,
    subagents: true,
    activity: true,
  },
  codex: {
    edit: false,
    regenerate: false,
    compact: false,
    steer: true,
    copy: false,
    subagents: false,
    activity: false,
  },
} satisfies Record<ConversationType, AgentCapabilities>;
