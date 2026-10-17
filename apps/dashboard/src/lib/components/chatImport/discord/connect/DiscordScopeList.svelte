<script module lang="ts">
  import DoorOpen from "@lucide/svelte/icons/door-open";
  import History from "@lucide/svelte/icons/history";
  import Megaphone from "@lucide/svelte/icons/megaphone";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { m } from "@reintersect/copy/messages";

  const SCOPE_ITEMS = [
    {
      key: "read",
      Icon: MessagesSquare,
      label: m.chat_import_discord_connect_scope_read_label(),
      detail: m.chat_import_discord_connect_scope_read_detail(),
    },
    {
      key: "window",
      Icon: History,
      label: m.chat_import_discord_connect_scope_window_label(),
      detail: m.chat_import_discord_connect_scope_window_detail(),
    },
    {
      key: "post",
      Icon: Megaphone,
      label: m.chat_import_discord_connect_scope_post_label(),
      detail: m.chat_import_discord_connect_scope_post_detail(),
    },
    {
      key: "leave",
      Icon: DoorOpen,
      label: m.chat_import_discord_connect_scope_leave_label(),
      detail: m.chat_import_discord_connect_scope_leave_detail(),
    },
  ] as const;
</script>

<script lang="ts">
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    class?: string;
  }

  const { class: className }: Props = $props();

  const headingId = $props.id();
</script>

<section
  class={cn("overflow-hidden rounded-xl border border-border/70", className)}
  aria-labelledby={headingId}
>
  <h2 id={headingId} class="px-4 pt-3.5 text-xs font-medium text-muted-foreground sm:px-5">
    {m.chat_import_discord_connect_scope_heading()}
  </h2>

  <ul class="flex flex-col gap-3 px-4 pb-4 pt-3 sm:px-5">
    {#each SCOPE_ITEMS as item (item.key)}
      <li class="flex items-start gap-3">
        <span
          class="mt-px flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/70 text-foreground"
          aria-hidden="true"
        >
          <item.Icon class="size-3.5" />
        </span>
        <span class="flex min-w-0 flex-col">
          <span class="text-[13px] font-medium leading-5">{item.label}</span>
          <span class="text-[13px] leading-5 text-muted-foreground">{item.detail}</span>
        </span>
      </li>
    {/each}
  </ul>
</section>
