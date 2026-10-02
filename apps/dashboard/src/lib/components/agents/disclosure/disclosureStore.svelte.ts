import type { IndexedViewChainPart } from "$lib/components/agents/parts/types";
import { getContext, setContext, untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";

const CONVERSATION_LIMIT = 16;
const CONVERSATION_CONTEXT_KEY = Symbol("agent-disclosure-conversation");
const SCOPE_CONTEXT_KEY = Symbol("agent-disclosure-scope");

interface DisclosureIntent {
  open: boolean;
  whileActive: boolean;
}

interface DisclosureOptions {
  active?: () => boolean;
}

type DisclosureIntents = SvelteMap<string, DisclosureIntent>;
type ConversationIntentsLookup = () => DisclosureIntents | undefined;
type DisclosureScopeLookup = () => string;

export class DisclosureStore {
  readonly #conversations = new Map<string, DisclosureIntents>();

  conversation(conversationId: string) {
    const intents =
      this.#conversations.get(conversationId) ?? new SvelteMap<string, DisclosureIntent>();

    this.#conversations.delete(conversationId);
    this.#conversations.set(conversationId, intents);

    const [oldest] = this.#conversations.keys();

    if (this.#conversations.size > CONVERSATION_LIMIT && oldest !== undefined) {
      this.#conversations.delete(oldest);
    }

    return intents;
  }
}

export const disclosureStore = new DisclosureStore();

export const provideConversationDisclosure = (conversationId: () => string | undefined) => {
  const intents = $derived.by(() => {
    const id = conversationId();

    return id === undefined ? undefined : disclosureStore.conversation(id);
  });

  setContext<ConversationIntentsLookup>(CONVERSATION_CONTEXT_KEY, () => intents);
};

export const provideDisclosureScope = (scope: DisclosureScopeLookup) =>
  setContext(SCOPE_CONTEXT_KEY, scope);

export const partDisclosureKey = ({ part, partIndex }: IndexedViewChainPart) =>
  "toolCallId" in part ? part.toolCallId : `p${partIndex}`;

export const nestedDisclosureKey = (parent: string | undefined, child: string) =>
  parent === undefined ? undefined : `${parent}/${child}`;

export const useDisclosure = (
  key: () => string | undefined,
  { active }: DisclosureOptions = {},
) => {
  const conversationIntents = getContext<ConversationIntentsLookup | undefined>(
    CONVERSATION_CONTEXT_KEY,
  );
  const scope = getContext<DisclosureScopeLookup | undefined>(SCOPE_CONTEXT_KEY);

  let local = $state<DisclosureIntent>();

  const target = $derived.by(() => {
    const intents = conversationIntents?.();
    const itemKey = key();

    if (intents === undefined || scope === undefined || itemKey === undefined) return;

    return { intents, key: `${scope()}/${itemKey}` };
  });
  const isActive = $derived(active?.() ?? false);
  const stored = $derived(target === undefined ? local : target.intents.get(target.key));
  const expired = $derived(stored?.whileActive === true && !isActive);

  const write = (intent: DisclosureIntent | undefined) => {
    if (target === undefined) {
      local = intent;
      return;
    }
    if (intent === undefined) {
      target.intents.delete(target.key);
      return;
    }

    target.intents.set(target.key, intent);
  };

  $effect(() => {
    if (expired) untrack(() => write(undefined));
  });

  return {
    get intent() {
      return expired ? undefined : stored?.open;
    },
    set: (open: boolean) => write({ open, whileActive: isActive }),
  };
};
