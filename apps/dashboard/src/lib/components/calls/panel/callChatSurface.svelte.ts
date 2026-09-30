import type { QuoteCallMessageSource } from "@reintersect/tiptap/isomorphic";
import type {
  CurrentSelectionAnchor,
  SelectionAnchorState,
} from "$lib/components/textReactions/selectionAnchor.svelte";
import type {
  SurfaceAnchorTarget,
  TextReactionPresentation,
} from "$lib/components/textReactions/types";
import type { CallChatIdentity } from "./callChatCopy";
import { m } from "@reintersect/copy/messages";
import { recapClipboardHtml } from "@reintersect/recap-svelte/clipboard";
import { CallClipSchema } from "@reintersect/tiptap/isomorphic";
import { useIsPhone } from "@reintersect/ui";
import { Option, Schema } from "effect";
import { getContext, setContext, untrack } from "svelte";
import { on } from "svelte/events";
import { toast } from "svelte-sonner";
import { handOverQuoteNode } from "$lib/components/teams/postView/quoteHandoff";
import { buildQuoteFromSelection } from "$lib/components/textReactions/quoteFromSelection";
import { provideSelectionAnchor } from "$lib/components/textReactions/selectionAnchor.svelte";
import { callChatClipCall } from "./callChatCopy";

const CALL_CHAT_CONVERSATION_KEY = Symbol("callChatConversation");

const PHONE_SELECTION_GRACE_MS = 300;

export interface CallChatConversation extends CallChatIdentity {
  readonly teamId: string;
  readonly onQuoted?: () => void;
}

export interface AnchoredChatMessage {
  readonly id: string;
  readonly name: string;
  readonly createdAt: number;
  readonly pending?: boolean;
  readonly failed?: boolean;
}

export interface CallChatAnchors {
  readonly phoneSelection: CurrentSelectionAnchor | null;
  readonly targetFor: (message: AnchoredChatMessage) => SurfaceAnchorTarget | null;
}

export interface CallChatAnchorsInput {
  readonly presentation: TextReactionPresentation;
}

interface PhoneChatSelectionOptions {
  readonly selectionAnchor: SelectionAnchorState | undefined;
  readonly enabled: () => boolean;
}

export const provideCallChatConversation = (get: () => CallChatConversation | undefined) =>
  setContext(CALL_CHAT_CONVERSATION_KEY, get);

export const useCallChatConversation = () =>
  getContext<(() => CallChatConversation | undefined) | undefined>(CALL_CHAT_CONVERSATION_KEY) ??
  (() => undefined);

export const callMessageQuoteSource = (
  message: AnchoredChatMessage,
  { callId, postId, teamSlug }: CallChatConversation,
): QuoteCallMessageSource => ({
  kind: "callMessage",
  id: message.id,
  callId,
  postId,
  teamSlug,
  authorName: message.name,
  sentAt: message.createdAt,
});

export const callMessageClipHtml = (
  message: AnchoredChatMessage,
  conversation: CallChatConversation,
  current: CurrentSelectionAnchor,
) => {
  const call = callChatClipCall(conversation);

  return Option.getOrUndefined(
    Option.map(
      Schema.decodeUnknownOption(CallClipSchema)({
        source: call.source,
        title: call.title,
        body: {
          _tag: "chat",
          messageId: message.id,
          authorName: message.name,
          sentAt: message.createdAt,
          anchor: current.anchor,
        },
        text: current.text,
      }),
      (clip) => recapClipboardHtml({ clips: [clip], call }),
    ),
  );
};

export const callMessageTarget = (
  message: AnchoredChatMessage,
  conversation: CallChatConversation,
): SurfaceAnchorTarget => {
  const source = callMessageQuoteSource(message, conversation);
  const { onQuoted } = conversation;

  return {
    kind: "surface",
    id: `chat-${message.id}`,
    copySource: source,
    copyHtml: (current) => callMessageClipHtml(message, conversation, current),
    actions: {
      teamId: conversation.teamId,
      canReact: () => false,
      react: () => undefined,
      quote:
        onQuoted === undefined
          ? undefined
          : (current) => {
              const handedOver = handOverQuoteNode({
                postId: conversation.postId,
                node: buildQuoteFromSelection({ current, type: "comments", source }),
              });

              if (handedOver) onQuoted();
              else toast.error(m.calls_panel_chat_quote_handoff_failed());
            },
    },
  };
};

const selectedRange = (document: Document) => {
  const selection = document.getSelection();

  return selection === null || selection.isCollapsed || selection.rangeCount === 0
    ? null
    : selection.getRangeAt(0);
};

const usePhoneChatSelection = ({ selectionAnchor, enabled }: PhoneChatSelectionOptions) => {
  let current = $state.raw<CurrentSelectionAnchor | null>(null);

  $effect(() => {
    if (selectionAnchor === undefined || !enabled()) return;

    const timer = { id: 0 };
    const read = () => {
      window.clearTimeout(timer.id);

      const range = selectedRange(document);

      if (range !== null) {
        current = selectionAnchor.readRange(range);
        return;
      }

      timer.id = window.setTimeout(() => {
        current = null;
      }, PHONE_SELECTION_GRACE_MS);
    };
    const off = on(document, "selectionchange", read);

    return () => {
      off();
      window.clearTimeout(timer.id);
      current = null;
    };
  });

  return {
    get current() {
      return current;
    },
  };
};

export const useCallChatAnchors = (get: () => CallChatAnchorsInput) => {
  const member = untrack(() => get().presentation === "member");
  const conversation = useCallChatConversation();
  const selectionAnchor = member ? provideSelectionAnchor() : undefined;
  const isPhone = useIsPhone();
  const phone = usePhoneChatSelection({
    selectionAnchor,
    enabled: () => isPhone.current,
  });

  const anchors = $derived.by((): CallChatAnchors => {
    const current = get().presentation === "member" ? conversation() : undefined;

    return {
      get phoneSelection() {
        return phone.current;
      },
      targetFor: (message) =>
        current === undefined || message.pending === true || message.failed === true
          ? null
          : callMessageTarget(message, current),
    };
  });

  return {
    get anchors() {
      return anchors;
    },
    selectionAnchor,
  };
};
