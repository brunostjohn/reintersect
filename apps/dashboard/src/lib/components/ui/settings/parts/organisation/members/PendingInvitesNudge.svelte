<script lang="ts">
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import Mail from "@lucide/svelte/icons/mail";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    count: number;
    onclick: () => void;
  }

  const { count, onclick }: Props = $props();
</script>

<button
  type="button"
  class="group inline-flex h-8 items-center gap-2 self-start rounded-md px-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  {onclick}
  data-pending-invites-nudge=""
>
  <Mail class="size-3.5 shrink-0" aria-hidden="true" />
  <span class="tabular-nums">{m.settings_workspace_members_pending_count({ count })}</span>
  <ArrowRight
    class="size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
    aria-hidden="true"
  />
</button>
