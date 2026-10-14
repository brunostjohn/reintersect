import type { ShapeMessage } from "@reintersect/chat-import/channelKind";
import type { SlackExportMessage } from "./schema.ts";
import { Array, Option } from "effect";
import { classifyMessage } from "./messages.ts";
import { tsToMs } from "./window.ts";

const REPLY_KINDS = ["threadReply", "broadcast"];

export const slackShapeMessages = (messages: ReadonlyArray<SlackExportMessage>) =>
  Array.filterMap(messages, (message) =>
    Option.all({
      kind: classifyMessage(message),
      authorId: Option.fromNullable(message.user),
    }).pipe(
      Option.map(
        ({ kind, authorId }): ShapeMessage => ({
          authorId,
          atMs: tsToMs(message.ts),
          isReply: Array.contains(REPLY_KINDS, kind),
          chars: (message.text ?? "").length,
        }),
      ),
    ),
  );
