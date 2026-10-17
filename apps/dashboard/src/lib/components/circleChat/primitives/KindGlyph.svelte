<script module lang="ts">
  import type { ConversationKind } from "$lib/components/circleChat/types";
  import Bot from "@lucide/svelte/icons/bot";
  import FileText from "@lucide/svelte/icons/file-text";
  import Gavel from "@lucide/svelte/icons/gavel";
  import GitPullRequest from "@lucide/svelte/icons/git-pull-request";
  import Images from "@lucide/svelte/icons/images";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import Phone from "@lucide/svelte/icons/phone";
  import Video from "@lucide/svelte/icons/video";

  const KIND_ICONS: Record<ConversationKind, typeof Bot> = {
    message: MessageSquare,
    call: Phone,
    agentRun: Bot,
    pullRequest: GitPullRequest,
    decision: Gavel,
    writeUp: FileText,
    video: Video,
    screenshots: Images,
  };
</script>

<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    kind: ConversationKind;
    labelled?: boolean;
    class?: string;
  }

  const { kind, labelled = false, class: className }: Props = $props();

  const agentNoun = useAgentNoun();

  const Icon = $derived(KIND_ICONS[kind]);
  const label = $derived(m.circle_chat_kind({ kind, agent: agentNoun.title }));
</script>

<Icon
  class={cn("size-3.5 shrink-0 text-muted-foreground", className)}
  role={labelled ? "img" : undefined}
  aria-label={labelled ? label : undefined}
  aria-hidden={labelled ? undefined : "true"}
  data-kind={kind}
/>
