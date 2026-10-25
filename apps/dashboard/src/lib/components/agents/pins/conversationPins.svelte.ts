import type { PinMoveMethod } from "$lib/dnd/pinnedRowDnd.svelte";
import type { DropPosition, ReorderIntent } from "$lib/dnd/sortable";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators, queries } from "@reintersect/zero";
import { AGENT_CONVERSATION_PIN_LIMIT } from "@reintersect/zero/mutations";
import { Array, Option } from "effect";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { moveIntent } from "$lib/dnd/sortable";

export class ConversationPinsState {
  readonly #pins = useZeroQuery(() => queries.ai.pinnedConversations({}));
  readonly #pin = useZeroMutation(() => ({
    mutator: mutators.agentConversationPin.pin,
    errorMessage: m.agents_pin_failed(),
    key: (args: { conversationId: string }) => args.conversationId,
  }));
  readonly #unpin = useZeroMutation(() => ({
    mutator: mutators.agentConversationPin.unpin,
    errorMessage: m.agents_unpin_failed(),
    key: (args: { conversationId: string }) => args.conversationId,
  }));
  readonly #move = useZeroMutation(() => ({
    mutator: mutators.agentConversationPin.move,
    errorMessage: m.agents_pin_move_failed(),
    key: (args: { conversationId: string }) => args.conversationId,
  }));
  readonly #rows = $derived(
    Array.filterMap(this.#pins.current ?? [], ({ conversationId, position, conversation }) =>
      Option.map(Option.fromNullable(conversation), (pinned) => ({
        id: conversationId,
        position,
        conversation: pinned,
      })),
    ),
  );
  readonly #ids = $derived(new Set(this.#rows.map(({ id }) => id)));

  get rows() {
    return this.#rows;
  }

  get ids(): ReadonlySet<string> {
    return this.#ids;
  }

  get full() {
    return this.#rows.length >= AGENT_CONVERSATION_PIN_LIMIT;
  }

  isPinned(conversationId: string) {
    return this.#ids.has(conversationId);
  }

  isPending(conversationId: string) {
    return (
      this.#pin.isPendingFor(conversationId) ||
      this.#unpin.isPendingFor(conversationId) ||
      this.#move.isPendingFor(conversationId)
    );
  }

  pin(conversationId: string) {
    const last = Option.getOrNull(Option.map(Array.last(this.#rows), ({ position }) => position));

    void this.#pin.mutate({
      id: createId(),
      conversationId,
      position: generateKeyBetween(last, null),
    });
  }

  unpin(conversationId: string) {
    void this.#unpin.mutate({ conversationId });
  }

  reorder(intent: ReorderIntent, method: PinMoveMethod) {
    void this.#move.mutate({
      conversationId: intent.id,
      position: intent.position,
      beforeConversationId: intent.beforeId,
      afterConversationId: intent.afterId,
      method,
    });
  }

  canMove(conversationId: string, direction: DropPosition) {
    return moveIntent({ items: this.#rows, id: conversationId, direction }) !== null;
  }

  move(conversationId: string, direction: DropPosition) {
    const intent = moveIntent({ items: this.#rows, id: conversationId, direction });

    if (intent !== null) this.reorder(intent, "menu");
  }
}

export const useConversationPins = () => new ConversationPinsState();
