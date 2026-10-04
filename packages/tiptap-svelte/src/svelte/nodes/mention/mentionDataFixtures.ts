import type { MentionDataAdapter } from "#svelte/nodes/mention/types.ts";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";

export const MENTION_DATA_CONTEXT_KEY = Symbol.for("@reintersect/tiptap/mention-data-adapter");

export const mentionDataStub = (
  overrides: Partial<MentionDataAdapter> = {},
): MentionDataAdapter => ({
  selfMemberId: undefined,
  usePerson: () => settledQuery(),
  usePost: () => settledQuery(),
  useCircle: () => settledQuery(),
  useAgentConversation: () => settledQuery(),
  ...overrides,
});

export const mentionDataContext = (adapter: MentionDataAdapter) =>
  new Map<unknown, unknown>([[MENTION_DATA_CONTEXT_KEY, adapter]]);
