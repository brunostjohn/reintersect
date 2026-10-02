import { HttpApiBuilder } from "@effect/platform";
import { Layer } from "effect";
import { Api } from "#api";
import { PaidMiddlewareLive } from "#middleware/index";
import { agentTaskOutput, agentTaskParts } from "#routes/chatTaskChunks";

export const ChatTasksApiLive = HttpApiBuilder.group(Api, "ChatTasks", (handlers) =>
  handlers
    .handle("taskParts", ({ path: { id, taskId }, urlParams: { afterCursor } }) =>
      agentTaskParts({ conversationId: id, taskId, afterCursor: afterCursor ?? 0 }),
    )
    .handle("taskOutput", ({ path: { id, taskId }, urlParams: { afterCursor } }) =>
      agentTaskOutput({ conversationId: id, taskId, afterCursor: afterCursor ?? 0 }),
    ),
).pipe(Layer.provide(PaidMiddlewareLive));
