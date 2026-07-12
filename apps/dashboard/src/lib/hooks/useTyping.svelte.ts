import type { TypingScope } from "@reintersect/effect/schema";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useRealtimeActivity } from "$lib/realtimeActivity";

type MaybeTypingScope = TypingScope | null | undefined;

const isTypingScope = (scope: MaybeTypingScope): scope is TypingScope => scope != null;

class TypingHook {
  #auth = useAuthContext();
  #getScope: () => MaybeTypingScope;
  #store = useRealtimeActivity();

  scope: MaybeTypingScope;
  activeTypers: string[];

  constructor(getScope: () => MaybeTypingScope) {
    this.#getScope = getScope;
    this.scope = $derived(this.#getScope());
    // Self is already excluded server-side and again in the store's snapshot handler.
    this.activeTypers = $derived(
      isTypingScope(this.scope) ? this.#store.getTypers(this.scope, this.#auth.memberId) : [],
    );

    $effect(() => {
      const { scope } = this;
      if (!isTypingScope(scope)) return;

      const unregisterTypingScope = this.#store.registerTypingScope(scope, this.#auth.memberId);

      return () => {
        this.#store.stopTyping(scope, this.#auth.memberId);
        unregisterTypingScope();
      };
    });
  }

  startTyping() {
    if (!isTypingScope(this.scope)) return;
    this.#store.pulseTyping(this.scope, this.#auth.memberId);
  }

  stopTyping() {
    if (!isTypingScope(this.scope)) return;
    this.#store.stopTyping(this.scope, this.#auth.memberId);
  }
}

export const useTyping = (getScope: () => MaybeTypingScope) => new TypingHook(getScope);
