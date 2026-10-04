import type { JSONContent } from "@tiptap/core";
import { Effect } from "effect";
import {
  chatRefused,
  decodeChatMessage,
  decodeChatPage,
  decodeEmoji,
  fail,
  notJoinable,
  withMember,
} from "./callApiCodec";

export interface ConnectedCallApiOptions {
  readonly mirrorId: string;
}

export const createConnectedCallApi = ({ mirrorId }: ConnectedCallApiOptions) => {
  const path = { mirrorId };

  return {
    join: () =>
      withMember((calls) =>
        calls.joinConnectedCall({ path }).pipe(
          Effect.catchTags({
            CallNotJoinableError: notJoinable,
            ConnectCircleReadOnlyError: () => fail({ kind: "readOnly" }),
          }),
        ),
      ),
    connected: async (participantSid: string) => {
      await withMember((calls) =>
        calls.connectedToConnectedCall({ path, payload: { participantSid } }),
      );
    },
    end: async () => {
      await withMember((calls) => calls.endConnectedCall({ path }));
    },
    sendChat: (body: JSONContent) =>
      withMember((calls) =>
        calls
          .postConnectedCallChat({ path, payload: { body: JSON.stringify(body) } })
          .pipe(
            Effect.flatMap(decodeChatMessage),
            Effect.catchTags({ CallChatMessageInvalidError: chatRefused }),
          ),
      ),
    reactChat: (messageId: string, emoji: string) =>
      withMember((calls) =>
        decodeEmoji(emoji).pipe(
          Effect.flatMap((valid) =>
            calls.toggleConnectedCallChatReaction({
              path: { mirrorId, messageId },
              payload: { emoji: valid },
            }),
          ),
        ),
      ),
    loadChatHistory: () =>
      withMember((calls) =>
        calls.listConnectedCallChat({ path, urlParams: {} }).pipe(Effect.flatMap(decodeChatPage)),
      ),
  };
};
