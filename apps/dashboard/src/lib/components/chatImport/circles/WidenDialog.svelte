<script lang="ts">
  import type { CircleDraftChannel } from "./types";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog } from "@reintersect/ui";
  import { Option } from "effect";
  import { draftChannelLabel } from "./channelKind";

  interface Props {
    open: boolean;
    circle: string;
    channels: readonly CircleDraftChannel[];
    general?: boolean;
    note?: Option.Option<string>;
    onConfirm: () => void;
  }

  let {
    open = $bindable(),
    circle,
    channels,
    general = false,
    note = Option.none(),
    onConfirm,
  }: Props = $props();

  const title = $derived(
    general ? m.chat_import_widen_general_title() : m.chat_import_widen_title({ circle }),
  );

  const confirm = () => {
    onConfirm();
    open = false;
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content class="gap-4 sm:max-w-md sm:rounded-xl">
    <AlertDialog.Header class="space-y-1.5 text-left">
      <AlertDialog.Title class="text-base">{title}</AlertDialog.Title>
      <AlertDialog.Description class="text-pretty text-sm">
        {m.chat_import_widen_description({ count: channels.length, circle })}
      </AlertDialog.Description>
    </AlertDialog.Header>

    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <ul
      class="flex max-h-48 flex-col overflow-y-auto overscroll-contain rounded-md border border-border/70 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={m.chat_import_widen_list_label({ circle })}
      tabindex="0"
    >
      {#each channels as channel (channel.id)}
        <li class="flex min-w-0 items-center gap-2 px-3 py-1.5 text-[13px] leading-5">
          <span class="truncate">{draftChannelLabel(channel)}</span>
          <Lock class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
        </li>
      {/each}
    </ul>

    {#if Option.isSome(note)}
      <p class="text-pretty text-xs leading-[1.35] text-muted-foreground">{note.value}</p>
    {/if}

    <AlertDialog.Footer class="gap-2 sm:space-x-0">
      <AlertDialog.Cancel class="mt-0">
        {general ? m.common_actions_go_back() : m.chat_import_widen_cancel()}
      </AlertDialog.Cancel>
      <AlertDialog.Action onclick={confirm}>
        {general ? m.chat_import_widen_general_confirm() : m.chat_import_make_public()}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
