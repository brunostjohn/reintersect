import { COMPACTION_SYSTEM_EVENT_KIND, EXECUTE_SYSTEM_EVENT_KIND } from "@reintersect/database";
import {
  CompactionSystemEventDataSchema,
  ExecuteSystemEventDataSchema,
  SummarySystemEventDataSchema,
} from "@reintersect/effect/schema";
import { Effect, Match, Schema } from "effect";
import { renderCompactionBody } from "#ai/compaction/render";
import { loadRetainedUserMessages } from "#ai/compaction/retainedUserMessages";
import { renderExecuteBrief } from "#ai/execute/index";
import { agentTaskSnapshots } from "#exports/services/agentTasks";

export interface RenderSystemEventOptions {
  readonly chat: {
    readonly id: string;
    readonly memberId: string;
    readonly organizationId: string;
  };
  readonly event: {
    readonly id: string;
    readonly kind: string;
    readonly data: unknown;
    readonly actorId: string | null;
    readonly createdAt: Date;
  };
  readonly sortPath: string;
  readonly attributeSenders: boolean;
  readonly codingEnabled?: boolean;
}

export interface RenderedSystemEvent {
  readonly id: string;
  readonly kind: string;
  readonly body: string;
}

export class SystemEventDataInvalidError extends Schema.TaggedError<SystemEventDataInvalidError>()(
  "SystemEventDataInvalidError",
  {
    conversationId: Schema.String,
    systemEventId: Schema.String,
    kind: Schema.String,
  },
) {}

const invalidData = ({ chat, event }: RenderSystemEventOptions) =>
  new SystemEventDataInvalidError({
    conversationId: chat.id,
    systemEventId: event.id,
    kind: event.kind,
  });

const summaryBody = (options: RenderSystemEventOptions) =>
  Schema.decodeUnknown(SummarySystemEventDataSchema)(options.event.data).pipe(
    Effect.map(({ summary }) => summary),
    Effect.mapError(() => invalidData(options)),
  );

const compactionBody = (options: RenderSystemEventOptions) =>
  Schema.decodeUnknown(CompactionSystemEventDataSchema)(options.event.data).pipe(
    Effect.mapError(() => invalidData(options)),
    Effect.flatMap((data) =>
      data.status === "pending"
        ? Effect.succeed("")
        : Effect.all(
            [
              loadRetainedUserMessages({
                conversationId: options.chat.id,
                beforeSortPath: options.sortPath,
                attributeSenders: options.attributeSenders,
                codingEnabled: options.codingEnabled,
              }),
              agentTaskSnapshots({ conversationId: options.chat.id, states: ["Running"] }),
            ],
            { concurrency: 2 },
          ).pipe(
            Effect.map(([retainedUserMessages, runningTasks]) =>
              renderCompactionBody({ summary: data.summary, retainedUserMessages, runningTasks }),
            ),
          ),
    ),
  );

const executeBody = (options: RenderSystemEventOptions) =>
  Schema.decodeUnknown(ExecuteSystemEventDataSchema)(options.event.data).pipe(
    Effect.mapError(() => invalidData(options)),
    Effect.flatMap((data) =>
      renderExecuteBrief({
        conversationId: options.chat.id,
        owner: { memberId: options.chat.memberId, orgId: options.chat.organizationId },
        event: {
          id: options.event.id,
          actorId: options.event.actorId,
          createdAt: options.event.createdAt,
        },
        data,
      }),
    ),
  );

export const renderSystemEvent = Effect.fn("ai.renderSystemEvent")(
  (options: RenderSystemEventOptions) =>
    Match.value(options.event.kind).pipe(
      Match.when(EXECUTE_SYSTEM_EVENT_KIND, () => executeBody(options)),
      Match.when(COMPACTION_SYSTEM_EVENT_KIND, () => compactionBody(options)),
      Match.orElse(() => summaryBody(options)),
      Effect.map((body) => ({ id: options.event.id, kind: options.event.kind, body })),
    ),
);
