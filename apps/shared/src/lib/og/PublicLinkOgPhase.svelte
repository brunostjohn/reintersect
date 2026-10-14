<script module lang="ts">
  import type { PublicChatPhase } from "$lib/publicLinks/conversation/statusText";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import CircleDashed from "@lucide/svelte/icons/circle-dashed";
  import Contrast from "@lucide/svelte/icons/contrast";
  import Gavel from "@lucide/svelte/icons/gavel";
  import Handshake from "@lucide/svelte/icons/handshake";
  import Hourglass from "@lucide/svelte/icons/hourglass";
  import MessageCircle from "@lucide/svelte/icons/message-circle";

  const ICONS = {
    discussing: MessageCircle,
    waiting: Hourglass,
    agreed: Handshake,
    decided: Gavel,
    doing: Contrast,
    done: CircleCheck,
    quiet: CircleDashed,
  } satisfies Record<PublicChatPhase, typeof Gavel>;
</script>

<script lang="ts">
  interface Props {
    phase: PublicChatPhase;
    size: number;
    color: string;
  }

  const { phase, size, color }: Props = $props();

  const Icon = $derived(ICONS[phase]);
</script>

<Icon {size} {color} strokeWidth={2.25} />
