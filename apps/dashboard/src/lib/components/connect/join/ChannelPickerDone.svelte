<script lang="ts">
  import type { ChosenChannel, ChosenChannelPlace } from "./types";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import Copy from "@lucide/svelte/icons/copy";
  import { m } from "@reintersect/copy/messages";
  import { Button, copyTextToClipboard } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import { channelPickerDoneCopy } from "./channels";

  interface Props {
    chosen: ChosenChannel;
    place: ChosenChannelPlace;
  }

  const { chosen, place }: Props = $props();

  const titleId = $props.id();

  const copy = $derived(channelPickerDoneCopy({ place, channel: chosen.channelName }));

  const copyLink = async () => {
    try {
      await copyTextToClipboard(chosen.readOnlyUrl);
      toast.success(m.common_status_link_copied());
    } catch {
      toast.error(m.common_feedback_couldnt_copy_link());
    }
  };
</script>

<section class="flex flex-col gap-8" data-testid="connect-channel-picker-done">
  <div class="flex flex-col gap-4">
    <span class="flex size-10 items-center justify-center rounded-full bg-muted">
      <CircleCheck class="size-5" aria-hidden="true" />
    </span>
    <div class="flex flex-col gap-2">
      <h1 class="text-balance text-xl font-semibold tracking-tight sm:text-2xl" role="status">
        {copy.title}
      </h1>
      <p class="break-words text-sm text-muted-foreground">{copy.body}</p>
      {#if copy.next}
        <p class="text-pretty text-sm text-muted-foreground">{copy.next}</p>
      {/if}
    </div>
  </div>

  <section aria-labelledby={titleId} class="flex flex-col gap-3 rounded-xl border px-4 py-4">
    <div class="flex flex-col gap-1">
      <h2 id={titleId} class="text-sm font-medium">{m.connect_join_done_read_only_link()}</h2>
      <p class="text-[13px] text-muted-foreground">{copy.readOnlyHint}</p>
    </div>
    <div class="flex min-w-0 items-center gap-2 rounded-md border bg-muted/40 py-1 pl-3 pr-1">
      <a
        href={chosen.readOnlyUrl}
        class="ph-no-capture min-w-0 flex-1 truncate font-mono text-[13px] underline-offset-2 hover:underline"
        data-testid="connect-join-read-only-url"
      >
        {chosen.readOnlyUrl}
      </a>
      <Button variant="ghost" size="sm" class="shrink-0" onclick={() => void copyLink()}>
        <Copy aria-hidden="true" />
        {m.common_actions_copy()}
      </Button>
    </div>
  </section>
</section>
