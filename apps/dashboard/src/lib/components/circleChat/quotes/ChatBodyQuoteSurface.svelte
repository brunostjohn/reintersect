<script module lang="ts">
  import type { JSONContent } from "@tiptap/core";

  const EMPTY_PARAGRAPH: JSONContent = { type: "paragraph" };
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { SurfaceAnchorTarget } from "$lib/components/textReactions/types";
  import type { ReplyWithContent } from "./types";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { useAnchoredReactionSurface } from "$lib/components/textReactions/anchoredReactionSurface.svelte";
  import { buildQuoteFromSelection } from "$lib/components/textReactions/quoteFromSelection";

  interface Props {
    messageId: string;
    onquote?: ReplyWithContent;
    attachment?: Attachment<HTMLElement>;
  }

  let { messageId, onquote, attachment = $bindable() }: Props = $props();

  const interaction = useChatInteraction();

  const target = $derived<SurfaceAnchorTarget>({
    kind: "surface",
    id: `chat-${messageId}`,
    actions: {
      teamId: interaction.surface.reactionTeamId ?? "",
      canReact: () => false,
      react: () => undefined,
      quote:
        onquote === undefined
          ? undefined
          : (current) =>
              onquote([
                buildQuoteFromSelection({
                  current,
                  type: "comments",
                  source: { kind: "reply", id: messageId },
                }),
                EMPTY_PARAGRAPH,
              ]),
    },
  });

  const surface = useAnchoredReactionSurface(() => ({
    id: `chat-${messageId}`,
    groups: [],
    viewerKey: undefined,
    target,
  }));

  ({ attachment } = surface);
</script>
