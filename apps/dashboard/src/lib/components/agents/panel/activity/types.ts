import type { Effect } from "effect";
import type { ConversationTask } from "$lib/components/agents/activity/types";
import type { ConversationPanelState } from "$lib/components/agents/panel/panelState.svelte";
import type { APIClient } from "$lib/effect/api";

type TaskOutputCall = APIClient["ChatTasks"]["taskOutput"];

type CommandOutputCall = APIClient["Chat"]["codingCommandOutput"];

export type TaskChunkReadError =
  | Effect.Effect.Error<ReturnType<TaskOutputCall>>
  | Effect.Effect.Error<ReturnType<CommandOutputCall>>;

export interface TaskChunkPage<C> {
  readonly chunks: ReadonlyArray<C>;
  readonly cursor: number;
  readonly hasMore: boolean;
}

export type TaskChunkPageReader<C> = (
  afterCursor: number,
) => Effect.Effect<TaskChunkPage<C>, TaskChunkReadError, APIClient>;

export interface TaskChunkCallbacks<C> {
  readonly onChunks: (chunks: ReadonlyArray<C>) => void;
  readonly onRead: () => void;
  readonly onMissing: () => void;
  readonly onFailed: () => void;
}

export interface TaskChunkTransportHandle {
  readonly follow: (live: boolean) => void;
  readonly stop: () => void;
}

export type TaskChunkTransport<C> = (callbacks: TaskChunkCallbacks<C>) => TaskChunkTransportHandle;

export interface TaskChunkStream<C> {
  readonly key: string;
  readonly transport: TaskChunkTransport<C>;
}

export interface TaskChunkFeedOptions<C> {
  readonly stream: () => TaskChunkStream<C> | undefined;
  readonly live: () => boolean;
}

export interface TaskOutputChunk {
  readonly cursor: number;
  readonly stream: "Stdout" | "Stderr";
  readonly content: string;
}

export type TaskOutputTarget =
  | { readonly kind: "taskOutput"; readonly conversationId: string; readonly taskId: string }
  | { readonly kind: "commandOutput"; readonly conversationId: string; readonly commandId: string };

export interface ActivityTransports {
  readonly output: (target: TaskOutputTarget) => TaskChunkTransport<TaskOutputChunk>;
}

export interface ActivityGroups {
  readonly running: ReadonlyArray<ConversationTask>;
  readonly finished: ReadonlyArray<ConversationTask>;
}

export type ActivitySection = keyof ActivityGroups;

export type ActivityListItem =
  | {
      readonly type: "heading";
      readonly key: string;
      readonly section: ActivitySection;
      readonly count: number;
    }
  | { readonly type: "task"; readonly key: string; readonly task: ConversationTask };

export type ActivityRowAction = "openSubagent" | "toggleOutput" | "none";

export type ActivityPanel = Pick<
  ConversationPanelState,
  "openActivity" | "openSubagent" | "openCommandTerminal"
>;

export type ActivityTabPanel = Pick<
  ConversationPanelState,
  "activityFocus" | "consumeActivityFocus"
>;

export interface ActivityNavigatorOptions {
  readonly panel: ActivityPanel;
  readonly task: (taskId: string) => ConversationTask | undefined;
  readonly enabled: () => boolean;
}
