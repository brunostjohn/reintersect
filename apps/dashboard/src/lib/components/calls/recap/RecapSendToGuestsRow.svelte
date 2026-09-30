<script lang="ts">
  import type { RecapSend } from "./recapGuests";
  import Mail from "@lucide/svelte/icons/mail";
  import MailCheck from "@lucide/svelte/icons/mail-check";
  import { m } from "@reintersect/copy/messages";
  import { ECHO_ACTION_CLASSES } from "$lib/components/calls/echo/echoAction";
  import { formatCallStart } from "$lib/components/calls/stage/callTime";

  const STYLES = ECHO_ACTION_CLASSES.inline;

  interface Props {
    sends: readonly RecapSend[];
    nowMs?: number;
    onOpen: () => void;
  }

  const { sends, nowMs = Date.now(), onOpen }: Props = $props();

  const sentTo = ({ names: [name, ...others] }: RecapSend) =>
    others.length === 0
      ? m.calls_recap_send_sent_to({ name })
      : m.calls_recap_send_sent_to_others({ name, count: others.length });
</script>

<section
  aria-label={m.calls_recap_send_label()}
  class="flex gap-2 text-[13px] leading-6 text-muted-foreground"
>
  <span class="flex h-[1lh] w-3.5 shrink-0 items-center justify-center" aria-hidden="true">
    {#if sends.length === 0}
      <Mail class="size-3.5" />
    {:else}
      <MailCheck class="size-3.5" />
    {/if}
  </span>
  <div class="flex min-w-0 flex-1 flex-wrap items-start gap-x-3 gap-y-1">
    {#if sends.length === 0}
      <p class="[text-wrap:pretty]">{m.calls_recap_send_unsent()}</p>
    {:else}
      <ul class="flex min-w-0 flex-col">
        {#each sends as send (send.key)}
          <li class="[overflow-wrap:anywhere] [text-wrap:pretty]">
            <span class="text-foreground/80">{sentTo(send)}</span>
            <span aria-hidden="true">·</span>
            <time class="tabular-nums" datetime={new Date(send.sentAt).toISOString()}
              >{formatCallStart(send.sentAt, nowMs)}</time
            >
          </li>
        {/each}
      </ul>
    {/if}
    <button type="button" class={STYLES.button} aria-haspopup="dialog" onclick={onOpen}>
      {m.calls_recap_send_action()}
    </button>
  </div>
</section>
