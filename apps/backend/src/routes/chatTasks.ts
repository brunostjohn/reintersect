import { HttpApiBuilder } from "@effect/platform";
import { Layer } from "effect";
import { Api } from "#api";
import { PaidMiddlewareLive } from "#middleware/index";
import { agentTaskOutput } from "#routes/chatTaskChunks";

export const ChatTasksApiLive = HttpApiBuilder.group(Api, "ChatTasks", (handlers) =>
  handlers.handle("taskOutput", ({ path: { id, taskId }, urlParams: { afterCursor } }) =>
    agentTaskOutput({ conversationId: id, taskId, afterCursor: afterCursor ?? 0 }),
  ),
).pipe(Layer.provide(PaidMiddlewareLive));
