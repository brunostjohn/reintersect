import type { AgentErrorData, AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ChatTransport } from "ai";
import type {
  AgentChatDevToolsHandle,
  ForcedModel,
  ForcedProviderGate,
} from "$lib/components/agents/devtoolsSeam.svelte";

const RECORDED_CHUNK_CAP = 1000;

export interface ScriptedTransportSlot {
  key: string;
  label: string;
  transport: ChatTransport<AgentUIMessage>;
  align: (messages: readonly AgentUIMessage[]) => readonly AgentUIMessage[] | null;
}

export interface RecordedChunk {
  at: number;
  chunk: unknown;
}

class AgentChatDevTools {
  #scripted = $state.raw<ScriptedTransportSlot | null>(null);
  #forcedProviderGate = $state<ForcedProviderGate | null>(null);
  #forcedModel = $state.raw<ForcedModel | null>(null);
  #simulatedError = $state.raw<AgentErrorData | null>(null);
  #forceExhaustedReconnects = $state(false);
  #chunkDelayMs = $state<number | null>(null);
  #cutAfterChunks = $state<number | null>(null);
  #recording = $state(false);
  #recorded = $state.raw<readonly RecordedChunk[]>([]);
  #handle = $state.raw<AgentChatDevToolsHandle | null>(null);

  get scripted() {
    return this.#scripted;
  }

  set scripted(value: ScriptedTransportSlot | null) {
    this.#scripted = value;
  }

  get forcedProviderGate() {
    return this.#forcedProviderGate;
  }

  set forcedProviderGate(value: ForcedProviderGate | null) {
    this.#forcedProviderGate = value;
  }

  get forcedModel() {
    return this.#forcedModel;
  }

  set forcedModel(value: ForcedModel | null) {
    this.#forcedModel = value;
  }

  get simulatedError() {
    return this.#simulatedError;
  }

  set simulatedError(value: AgentErrorData | null) {
    this.#simulatedError = value;
  }

  get forceExhaustedReconnects() {
    return this.#forceExhaustedReconnects;
  }

  set forceExhaustedReconnects(value: boolean) {
    this.#forceExhaustedReconnects = value;
  }

  get chunkDelayMs() {
    return this.#chunkDelayMs;
  }

  set chunkDelayMs(value: number | null) {
    this.#chunkDelayMs = value;
  }

  get cutAfterChunks() {
    return this.#cutAfterChunks;
  }

  set cutAfterChunks(value: number | null) {
    this.#cutAfterChunks = value;
  }

  get recording() {
    return this.#recording;
  }

  set recording(value: boolean) {
    this.#recording = value;
  }

  get recorded() {
    return this.#recorded;
  }

  get handle() {
    return this.#handle;
  }

  recordChunk(chunk: unknown) {
    if (!this.#recording) return;

    this.#recorded = [
      ...this.#recorded.slice(-(RECORDED_CHUNK_CAP - 1)),
      { at: Date.now(), chunk },
    ];
  }

  clearRecorded() {
    this.#recorded = [];
  }

  register(handle: AgentChatDevToolsHandle) {
    this.#handle = handle;
  }

  unregister(handle: AgentChatDevToolsHandle) {
    if (this.#handle === handle) this.#handle = null;
  }

  reset() {
    this.#scripted = null;
    this.#forcedProviderGate = null;
    this.#forcedModel = null;
    this.#simulatedError = null;
    this.#forceExhaustedReconnects = false;
    this.#chunkDelayMs = null;
    this.#cutAfterChunks = null;
    this.#recording = false;
  }

  dispose() {
    this.reset();
    this.#recorded = [];
    this.#handle = null;
  }
}

export const agentChatDevTools = new AgentChatDevTools();

if (import.meta.hot) {
  import.meta.hot.dispose(() => agentChatDevTools.dispose());
}
