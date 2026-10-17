import type {
  ChatExtraMenuItems,
  ChatSurface,
  ChatUnreactInput,
} from "@/components/chat/model/surface";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { NativeMenuItem } from "@/components/native/types";
import { createContext, useContext } from "react";
import { useSurfaceReactions, useSurfaceWritable } from "@/components/chat/model/surfaceHooks";

export interface ChatExtrasMenuInput {
  readonly row: ChatMessageRow;
  readonly writable: boolean;
  readonly removeAgent: ((input: ChatUnreactInput) => void) | undefined;
}

export interface ChatExtrasMenu {
  readonly itemsFor: (input: ChatExtrasMenuInput) => ReadonlyArray<NativeMenuItem>;
}

const NO_ITEMS: ReadonlyArray<NativeMenuItem> = [];

export const ChatExtrasContext = createContext<ChatExtrasMenu | null>(null);

export const useChatExtraMenuItems = (surface: ChatSurface): ChatExtraMenuItems => {
  const menu = useContext(ChatExtrasContext);
  const writable = useSurfaceWritable(surface).current;
  const { removeAgent } = useSurfaceReactions(surface);

  return (row) => (menu === null ? NO_ITEMS : menu.itemsFor({ row, writable, removeAgent }));
};
