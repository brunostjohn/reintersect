import type { ProviderOptions } from "@ai-sdk/provider-utils";
import type { ModelMessage, ToolSet } from "ai";
import { Array, Option, pipe, Record } from "effect";

const EPHEMERAL_CACHE_CONTROL = { type: "ephemeral" } as const;

const withoutAnthropicCacheControl = (providerOptions: ProviderOptions) =>
  pipe(
    Record.get(providerOptions, "anthropic"),
    Option.map((anthropic) => Record.remove(anthropic, "cacheControl")),
    Option.filter((anthropic) => !Record.isEmptyRecord(anthropic)),
    Option.match({
      onNone: () => Record.remove(providerOptions, "anthropic"),
      onSome: (anthropic) => ({ ...providerOptions, anthropic }),
    }),
  );

const clearBreakpoint = (message: ModelMessage): ModelMessage =>
  message.providerOptions === undefined
    ? message
    : { ...message, providerOptions: withoutAnthropicCacheControl(message.providerOptions) };

const setBreakpoint = (message: ModelMessage): ModelMessage => ({
  ...message,
  providerOptions: {
    ...message.providerOptions,
    anthropic: { ...message.providerOptions?.anthropic, cacheControl: EPHEMERAL_CACHE_CONTROL },
  },
});

export const withTrailingCacheBreakpoint = (messages: readonly ModelMessage[]) =>
  Array.map(messages, (message, index) =>
    index === messages.length - 1 ? setBreakpoint(message) : clearBreakpoint(message),
  );

export const definitionOnly = <TOOLS extends ToolSet>(tools: TOOLS): ToolSet =>
  Record.map(tools, ({ execute, ...definition }) => definition);
