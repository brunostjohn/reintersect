import type { ConversationActivityInputs, ConversationTask, TaskLookupOptions } from "./types";
import { getAgentConversationOpenQueries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { getContext, setContext } from "svelte";
import { useZeroQuery } from "$lib/components/zero";
import {
  mergeConversationTasks,
  tasksByHarnessAgentId,
  tasksById,
  tasksByToolCallId,
} from "./conversationTasks";

const CONVERSATION_ACTIVITY_KEY = Symbol("agent-conversation-activity");

const NO_TASKS: ReadonlyArray<ConversationTask> = [];

export class ConversationActivity {
  readonly #inputs: () => ConversationActivityInputs;
  readonly #enabled: boolean;
  readonly #conversationId: string | undefined;
  readonly #open;
  readonly #recent;
  readonly #live;
  readonly #tasks: ReadonlyArray<ConversationTask>;
  readonly #byId: ReadonlyMap<string, ConversationTask>;
  readonly #byToolCallId: ReadonlyMap<string, ConversationTask>;
  readonly #byHarnessAgentId: ReadonlyMap<string, ConversationTask>;

  constructor(inputs: () => ConversationActivityInputs) {
    this.#inputs = inputs;
    this.#enabled = $derived(inputs().enabled ?? true);
    this.#conversationId = $derived(this.#enabled ? inputs().conversationId : undefined);
    this.#open = $derived(
      this.#conversationId === undefined
        ? undefined
        : getAgentConversationOpenQueries({ conversationId: this.#conversationId, activity: true }),
    );
    this.#recent = useZeroQuery(
      () => this.#open?.tasks,
      () => ({ ttl: "5m" }),
    );
    this.#live = useZeroQuery(
      () => this.#open?.runningTasks,
      () => ({ ttl: "5m" }),
    );
    this.#tasks = $derived(
      mergeConversationTasks(this.#recent.current ?? NO_TASKS, this.#live.current ?? NO_TASKS),
    );
    this.#byId = $derived(tasksById(this.#tasks));
    this.#byToolCallId = $derived(tasksByToolCallId(this.#tasks));
    this.#byHarnessAgentId = $derived(tasksByHarnessAgentId(this.#tasks));
  }

  get tasks() {
    return this.#tasks;
  }

  get loading() {
    return this.#recent.loading || this.#live.loading;
  }

  get failed() {
    return this.#recent.error !== undefined || this.#live.error !== undefined;
  }

  get turnLive() {
    return this.#inputs().turnLive;
  }

  retry() {
    this.#recent.refetch();
    this.#live.refetch();
  }

  byId(id: string) {
    return this.#byId.get(id);
  }

  byToolCallId(toolCallId: string) {
    return this.#byToolCallId.get(toolCallId);
  }

  stepTask({ toolCallId, kind }: TaskLookupOptions) {
    const task = this.#byToolCallId.get(toolCallId);

    return task?.kind === kind ? task : undefined;
  }

  agentTask(agentIds: ReadonlyArray<string>) {
    return Option.getOrUndefined(
      Array.findFirst(agentIds, (agentId) =>
        Option.fromNullable(this.#byHarnessAgentId.get(agentId)),
      ),
    );
  }
}

export const provideConversationActivity = (inputs: () => ConversationActivityInputs) =>
  setContext(CONVERSATION_ACTIVITY_KEY, new ConversationActivity(inputs));

export const useConversationActivity = () =>
  getContext<ConversationActivity | undefined>(CONVERSATION_ACTIVITY_KEY);
