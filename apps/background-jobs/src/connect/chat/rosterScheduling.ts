import type { ScheduleChatRosterSyncOptions } from "#connect/chat/rosterTypes";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export class ConnectChatRosterScheduling extends Context.Tag(
  "@reintersect/background-jobs/connect/ConnectChatRosterScheduling",
)<
  ConnectChatRosterScheduling,
  {
    readonly sync: (
      options: ScheduleChatRosterSyncOptions,
    ) => Effect.Effect<void, AddJobError | GetQueueError>;
  }
>() {}
