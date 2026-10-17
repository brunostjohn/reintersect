import type { ChatDeleteLifecycle, ChatSurface } from "@/components/chat/model/surface";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { NativeMenuItem } from "@/components/native/types";
import type { MenuAccessibilityAction } from "./chatMessageMenuItems";
import type { QuickReaction } from "./quickReactions";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import * as Clipboard from "expo-clipboard";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Platform } from "react-native";
import {
  useSurfaceDelete,
  useSurfaceExtraMenuItems,
  useSurfacePermissions,
  useSurfaceReactions,
  useSurfaceWritable,
} from "@/components/chat/model/surfaceHooks";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { captureMobileEvent } from "@/lib/analytics";
import { confirmDestructive } from "@/lib/confirm";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { showToast } from "@/lib/toast";
import { chatMessageMenuItems, menuAccessibilityActions } from "./chatMessageMenuItems";
import { quickReactions, reactedWith } from "./quickReactions";
import { supportsReactionStrip } from "./reactionStrip";

type RowHandler = (row: ChatMessageRow) => void;

export interface ChatMessageHandlers {
  readonly onReply: RowHandler;
  readonly onEdit: RowHandler;
  readonly onOpenConversation?: RowHandler;
  readonly onShowInChat?: RowHandler;
}

export interface ChatMessageMenuHandlers extends ChatMessageHandlers {
  readonly onShowReactions: RowHandler;
}

export interface ChatMessageMenu {
  readonly items: ReadonlyArray<NativeMenuItem>;
  readonly strip: ReadonlyArray<QuickReaction> | null;
  readonly accessibility: ReadonlyArray<MenuAccessibilityAction>;
}

export interface ChatMessageMenuRequest {
  readonly row: ChatMessageRow;
  readonly handlers: ChatMessageMenuHandlers;
  readonly touch: number;
}

export interface ChatMessageActions {
  readonly surface: ChatSurface;
  readonly swipeEnabled: boolean;
  readonly selecting: boolean;
  readonly menuFor: (request: ChatMessageMenuRequest) => ChatMessageMenu;
  readonly addReaction: RowHandler;
  readonly toggleReaction: (row: ChatMessageRow, reaction: QuickReaction) => void;
}

const REACTION_STRIP = supportsReactionStrip({ os: Platform.OS, version: Platform.Version });

export const IDLE_MENU: ChatMessageMenu = { items: [], strip: null, accessibility: [] };

const DELETE_LIFECYCLE: ChatDeleteLifecycle = { onDeleted: () => undefined };

const bindRow = (handler: RowHandler | undefined, row: ChatMessageRow) =>
  handler === undefined ? undefined : () => handler(row);

const copyText = (text: string) =>
  void Clipboard.setStringAsync(text).then(
    () => {
      haptics.success();
      captureMobileEvent("conversation_text_copied", { source: "reply" });
    },
    (error: unknown) => {
      captureException(error);
      showToast({ kind: "error", title: m.circles_copy_text_failed() });
    },
  );

export const useChatMessageActions = (surface: ChatSurface): ChatMessageActions => {
  const permissions = useSurfacePermissions(surface);
  const writable = useSurfaceWritable(surface);
  const reactions = useSurfaceReactions(surface);
  const deletion = useSurfaceDelete(surface, DELETE_LIFECYCLE);
  const extraItemsFor = useSurfaceExtraMenuItems(surface);
  const memberId = useMyMemberId();
  const { pickEmoji } = useEmojiPicker();
  const isWritable = writable.current;
  const selecting = surface.selection?.active === true;
  const live = useRef({ reactions, deletion, extraItemsFor, pickEmoji });

  useLayoutEffect(() => {
    live.current = { reactions, deletion, extraItemsFor, pickEmoji };
  });

  return useMemo((): ChatMessageActions => {
    const addReaction = (row: ChatMessageRow) =>
      live.current.pickEmoji(
        (emoji) => {
          if (reactedWith({ reactions: row.reactions, emoji, memberId })) return;

          live.current.reactions.react({ message: row, emoji, source: "reaction_picker" });
        },
        { customEmoji: "reaction", teamId: surface.reactionTeamId },
      );

    const toggleReaction = (row: ChatMessageRow, { emoji, reacted }: QuickReaction) => {
      haptics.select();
      if (reacted) {
        live.current.reactions.unreact({ message: row, emoji });

        return;
      }

      live.current.reactions.react({ message: row, emoji, source: "reaction_picker" });
    };

    const confirmDelete = (row: ChatMessageRow) =>
      confirmDestructive({
        title: m.circle_chat_stream_delete_title(),
        message: surface.deleteDescription(row),
        confirmLabel: m.common_actions_delete(),
        onConfirm: () => {
          const { deletion: current } = live.current;
          if (!current.isPendingFor(row.messageId)) current.remove(row.messageId);
        },
      });

    const menuFor = ({ row, handlers }: ChatMessageMenuRequest): ChatMessageMenu => {
      if (selecting) return IDLE_MENU;

      const items = chatMessageMenuItems({
        row,
        canWrite: permissions.canWrite,
        canEdit: permissions.canEdit(row),
        canDelete: permissions.canDelete(row),
        extraItems: live.current.extraItemsFor(row),
        onReply: () => handlers.onReply(row),
        onAddReaction: isWritable ? () => addReaction(row) : undefined,
        onShowReactions: () => handlers.onShowReactions(row),
        onShowInChat: bindRow(handlers.onShowInChat, row),
        onOpenConversation: bindRow(handlers.onOpenConversation, row),
        onCopyText: () => copyText(row.plainText),
        onCopyLink: () => surface.copyLink(row),
        onEdit: () => handlers.onEdit(row),
        onDelete: () => confirmDelete(row),
      });

      return {
        items,
        strip: REACTION_STRIP && isWritable ? quickReactions(row.reactions, memberId) : null,
        accessibility: menuAccessibilityActions(items),
      };
    };

    return {
      surface,
      swipeEnabled: isWritable && !selecting,
      selecting,
      menuFor,
      addReaction,
      toggleReaction,
    };
  }, [surface, isWritable, selecting, permissions, memberId]);
};
