<script module lang="ts">
  const HAPPENED_ON = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

  const SECONDS_PER_MINUTE = 60;
</script>

<script lang="ts">
  import type { PublicChatItemSchema } from "@reintersect/effect/types/publicLink";
  import Bot from "@lucide/svelte/icons/bot";
  import Gavel from "@lucide/svelte/icons/gavel";
  import Handshake from "@lucide/svelte/icons/handshake";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";

  type EventItem = Exclude<typeof PublicChatItemSchema.Encoded, { readonly _tag: "message" }>;

  interface Props {
    item: EventItem;
  }

  const { item }: Props = $props();

  const happenedOn = $derived(HAPPENED_ON.format(Date.parse(item.at)));
</script>

{#snippet line(Icon: typeof Phone, tone: string)}
  <span class="flex w-8 shrink-0 justify-center" aria-hidden="true">
    <Icon class={["size-3.5", tone]} />
  </span>
{/snippet}

{#snippet separator()}
  <span class="shrink-0" aria-hidden="true">·</span>
{/snippet}

<div
  class="flex min-w-0 items-center gap-3 px-2 pt-3 text-[13px] leading-5 text-muted-foreground"
  data-testid="public-chat-event"
  data-event={item._tag}
>
  {#if item._tag === "call"}
    {@render line(Phone, "")}
    <span class="flex min-w-0 items-center gap-1.5">
      <span class="min-w-0 truncate font-medium text-foreground">
        {item.title
          ? m.public_links_viewer_call_titled({ title: item.title })
          : m.public_links_viewer_call()}
      </span>
      {#if item.durationSeconds !== null}
        {@render separator()}
        <span class="shrink-0">
          {m.public_links_viewer_call_minutes({
            count: Math.max(1, Math.round(item.durationSeconds / SECONDS_PER_MINUTE)),
          })}
        </span>
      {/if}
      {#if item.participantCount > 0}
        {@render separator()}
        <span class="shrink-0">
          {m.public_links_viewer_call_people({ count: item.participantCount })}
        </span>
      {/if}
    </span>
  {:else if item._tag === "callTopic"}
    {@render line(Phone, "")}
    <span class="min-w-0 truncate">
      {item.callTitle
        ? m.public_links_viewer_call_topic_titled({ title: item.callTitle })
        : m.public_links_viewer_call_topic()}
    </span>
  {:else if item._tag === "run"}
    {@render line(Bot, "")}
    <span class="flex min-w-0 items-center gap-1.5">
      <span class="min-w-0 truncate font-medium text-foreground">
        {item.title ?? m.public_links_viewer_run()}
      </span>
      {@render separator()}
      <span class="shrink-0">{m.public_links_viewer_run_state({ state: item.state })}</span>
    </span>
  {:else if item._tag === "decision"}
    {@render line(Gavel, "")}
    <a
      href="#decision"
      class="min-w-0 truncate rounded-sm font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {m.public_links_viewer_decision_moment({ title: item.title })}
    </a>
  {:else}
    {@render line(Handshake, "text-emerald-600 dark:text-emerald-400")}
    <span class="min-w-0 text-pretty text-foreground">
      {m.public_links_viewer_agreed_moment({ statement: item.statement })}
    </span>
  {/if}
  <time class="ml-auto shrink-0 text-xs tabular-nums" datetime={item.at}>{happenedOn}</time>
</div>
