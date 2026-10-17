<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import ShieldQuestion from "@lucide/svelte/icons/shield-question";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { agentKindIcon, agentKindName } from "$lib/components/agents/composer/agentKind";

  interface Props {
    kind: ConversationType;
    waiting: boolean;
    generating: boolean;
    failed: boolean;
    class?: string;
  }

  const { kind, waiting, generating, failed, class: className }: Props = $props();

  const KindIcon = $derived(agentKindIcon(kind));
</script>

<span class={cn("inline-flex h-5 items-center align-top", className)}>
  {#if waiting}
    <ShieldQuestion class="size-3.5 text-brand-600 dark:text-brand-300" aria-hidden="true" />
    <span class="sr-only">{m.common_status_waiting_for_approval()}</span>
  {:else if generating}
    <LoaderCircle
      class="size-3.5 text-brand-600 motion-safe:animate-spin dark:text-brand-300"
      aria-hidden="true"
    />
    <span class="sr-only">{m.agents_row_responding()}</span>
  {:else if failed}
    <TriangleAlert class="size-3.5 text-destructive" aria-hidden="true" />
    <span class="sr-only">{m.agents_status_last_reply_failed()}</span>
  {:else}
    <KindIcon class="size-3.5 text-muted-foreground" />
    <span class="sr-only">{agentKindName(kind)}</span>
  {/if}
</span>
