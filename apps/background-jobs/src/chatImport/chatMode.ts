import type { ChatImportRow } from "#chatImport/types";
import { CIRCLE_CHAT_FLAG } from "@reintersect/effect/schema/circleChat";
import { Effect, FiberRef, Layer, Option } from "effect";
import { evaluateOrganizationFlag } from "#memory/flag";

export type ChatImportHistoryMode = ChatImportRow["historyMode"];

export const ChatImportHistoryModeOverride = FiberRef.unsafeMake(
  Option.none<ChatImportHistoryMode>(),
);

export const withHistoryMode = (mode: ChatImportHistoryMode) =>
  Effect.locally(ChatImportHistoryModeOverride, Option.some(mode));

export const historyModeLayer = (mode: ChatImportHistoryMode) =>
  Layer.locallyScoped(ChatImportHistoryModeOverride, Option.some(mode));

export const chatModeFlag = Effect.fn("chatImport.chatModeFlag")(function* (
  organizationId: string,
) {
  const override = yield* FiberRef.get(ChatImportHistoryModeOverride);

  return yield* Option.match(override, {
    onSome: (mode) => Effect.succeed(mode === "chat"),
    onNone: () => evaluateOrganizationFlag({ flag: CIRCLE_CHAT_FLAG, organizationId }),
  });
});

export const isChatMode = ({ historyMode }: Pick<ChatImportRow, "historyMode">) =>
  historyMode === "chat";
