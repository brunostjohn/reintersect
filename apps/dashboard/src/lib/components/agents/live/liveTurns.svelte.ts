import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type {
  LiveCursorAnchor,
  LiveItem,
  LivePart,
  LiveSegmentRow,
  LiveSink,
  LiveStreamCursor,
  LiveTrailing,
  PersistedTurn,
} from "./types";
import { Array, Option } from "effect";
import { untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { createFrameScheduler } from "./frameScheduler";
import { LiveTurn } from "./liveTurn.svelte";

const LIVE_TURNS_LIMIT = 8;

const EMPTY_ROWS: readonly LiveSegmentRow[] = [];

const EMPTY_ITEMS: readonly LiveItem[] = [];

const EMPTY_PARTS: readonly LivePart[] = [];

const EMPTY_ANCHORS: readonly LiveCursorAnchor[] = [];

const EMPTY_MESSAGES: readonly AgentUIMessage[] = [];

export class LiveTurns implements LiveSink {
  readonly conversationId: string;
  readonly #turns = new SvelteMap<string, LiveTurn>();
  readonly #persisted = new Map<string, PersistedTurn>();
  readonly #anchors = new Map<string, readonly LiveCursorAnchor[]>();
  readonly #scheduler = createFrameScheduler({ run: () => untrack(() => this.#reconcile()) });
  readonly #released = new WeakSet<object>();
  #source: object | undefined;
  #raw = EMPTY_MESSAGES;
  #trailing = $state.raw<LiveTrailing | undefined>();
  #version = $state(0);

  constructor(conversationId: string) {
    this.conversationId = conversationId;
  }

  get trailing() {
    return this.#trailing;
  }

  get version() {
    return this.#version;
  }

  schedule = (messages: readonly AgentUIMessage[], source?: object) => {
    if (!this.#admit(source)) return;

    this.#raw = messages;
    this.#scheduler.schedule();
  };

  flush = (messages: readonly AgentUIMessage[], source?: object) => {
    if (!this.#admit(source)) return;

    this.#raw = messages;
    this.#scheduler.flush();
  };

  release = () => {
    if (this.#source !== undefined) this.#released.add(this.#source);

    this.#raw = EMPTY_MESSAGES;
    this.#anchors.clear();
  };

  cursor = ({ messageId, step, partIndex }: LiveStreamCursor) => {
    const rawIndex = Option.match(this.#rawMessage(messageId), {
      onNone: () => 0,
      onSome: ({ parts }) => parts.length,
    });
    const earlier = Array.filter(
      this.#anchors.get(messageId) ?? [],
      (anchor) => anchor.rawIndex < rawIndex,
    );

    this.#anchors.set(messageId, Array.append(earlier, { rawIndex, partIndex, step }));
  };

  setPersisted = (messageId: string, persisted: PersistedTurn) => {
    untrack(() => {
      const previous = this.#persisted.get(messageId);

      if (previous !== undefined && JSON.stringify(previous) === JSON.stringify(persisted)) return;

      this.#persisted.set(messageId, persisted);

      const turn = this.#turns.get(messageId);

      if (turn === undefined) return;

      this.#update(turn, Option.getOrUndefined(this.#rawMessage(messageId)));
      this.#version += 1;
    });
  };

  liveRows(messageId: string) {
    return this.#turns.get(messageId)?.rows ?? EMPTY_ROWS;
  }

  liveItems(messageId: string, chainAnchor: number) {
    return this.#turns.get(messageId)?.itemsOf(chainAnchor) ?? EMPTY_ITEMS;
  }

  openChainPatch(messageId: string, anchor: number) {
    return this.#turns.get(messageId)?.patchOf(anchor);
  }

  #admit(source: object | undefined) {
    if (source !== undefined && this.#released.has(source)) return false;

    this.#source = source;

    return true;
  }

  #rawMessage(messageId: string) {
    return Array.findLast(this.#raw, ({ id }) => id === messageId);
  }

  #open({ id, role, parts }: AgentUIMessage) {
    if (role !== "assistant" || parts.length === 0) return;

    const turn = new LiveTurn(this.conversationId, id);

    this.#turns.set(id, turn);

    return turn;
  }

  #update(turn: LiveTurn, message: AgentUIMessage | undefined) {
    turn.update({
      parts: message?.parts ?? EMPTY_PARTS,
      anchors: this.#anchors.get(turn.messageId) ?? EMPTY_ANCHORS,
      timing: message?.metadata?.timing,
      persisted: this.#persisted.get(turn.messageId),
    });
  }

  #trackTrailing() {
    const last = this.#raw.at(-1);

    if (last?.id === this.#trailing?.id && last?.role === this.#trailing?.role) return;

    this.#trailing = last === undefined ? undefined : { id: last.id, role: last.role };
  }

  #reconcile() {
    for (const message of this.#raw) {
      const turn = this.#turns.get(message.id) ?? this.#open(message);

      if (turn !== undefined) this.#update(turn, message);
    }

    this.#trackTrailing();
    this.#version += 1;
  }
}

const liveTurnsByConversation = new Map<string, LiveTurns>();

export const liveTurnsFor = (conversationId: string) => {
  const turns = liveTurnsByConversation.get(conversationId) ?? new LiveTurns(conversationId);

  liveTurnsByConversation.delete(conversationId);
  liveTurnsByConversation.set(conversationId, turns);

  const overflow = liveTurnsByConversation.size - LIVE_TURNS_LIMIT;

  for (const evicted of Array.take([...liveTurnsByConversation.keys()], overflow)) {
    liveTurnsByConversation.delete(evicted);
  }

  return turns;
};
