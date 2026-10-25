<script lang="ts">
  import type { RecapPerson } from "@reintersect/recap-svelte";
  import type { DebriefCarriedRow, DebriefOpenKind } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Check from "@lucide/svelte/icons/check";
  import { m } from "@reintersect/copy/messages";
  import {
    formatRecapDue,
    RECAP_META,
    RECAP_ROW,
    recapTargetAttributes,
  } from "@reintersect/recap-svelte";
  import { cn, FacehashAvatar } from "@reintersect/ui";
  import { ECHO_ACTION_CLASSES } from "$lib/components/calls/echo/echoAction";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import { carriedOwner } from "./carriedText";
  import { isExternalSource } from "./debriefSources";

  const STYLES = ECHO_ACTION_CLASSES.inline;

  const META_LINK =
    "inline-flex min-w-0 max-w-full items-center gap-0.5 rounded-sm transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  interface Props {
    row: DebriefCarriedRow;
    counterpart: string | null;
    people: readonly RecapPerson[];
    onkeep?: (memoryId: string) => void;
    onopen: (kind: DebriefOpenKind) => void;
  }

  const { row, counterpart, people, onkeep, onopen }: Props = $props();

  const textId = $props.id();

  const owner = $derived(carriedOwner({ owner: row.owner, counterpart, people }));
  const company = $derived(owner === null && row.side === "them" ? counterpart : null);
  const led = $derived(owner !== null || company !== null);
  const failed = $derived(row.phase === "failed");
</script>

{#snippet dot()}
  <span aria-hidden="true">·</span>
{/snippet}

{#snippet action()}
  {#if row.phase === "done"}
    <span class={STYLES.status} role="status">
      <span class={STYLES.icon}><Check class="size-3.5" aria-hidden="true" /></span>
      <span class={STYLES.label}>{m.calls_recap_debrief_kept()}</span>
    </span>
  {:else if onkeep}
    <button
      type="button"
      class={cn(STYLES.button, failed && STYLES.retry)}
      disabled={row.phase === "sending"}
      aria-busy={row.phase === "sending"}
      aria-describedby={textId}
      onclick={() => onkeep(row.memoryId)}
    >
      {#if row.phase === "sending"}
        <CallSpinner class="text-muted-foreground" />
      {/if}
      {failed ? m.calls_recap_debrief_keep_failed() : m.calls_recap_debrief_they_sent_it()}
    </button>
  {/if}
{/snippet}

<li
  {...recapTargetAttributes({ _tag: "debriefCarried", memoryId: row.memoryId })}
  class={cn(RECAP_ROW, "flex flex-col gap-1 text-sm leading-6")}
>
  <p id={textId} data-recap-text class="[text-wrap:pretty]">{row.text}</p>
  <div class={RECAP_META}>
    {#if owner !== null}
      <span class="inline-flex min-w-0 items-center gap-1.5">
        <FacehashAvatar
          id={owner.id}
          name={owner.name}
          imageUrl={owner.image}
          srcset={owner.imageSrcset}
          sizes="16px"
          class="size-4"
        />
        {#if row.probable}
          <span class="truncate text-muted-foreground" data-debrief-carried-probable="">
            {m.calls_recap_voice_probably({ name: owner.name })}
          </span>
        {:else}
          <span class="truncate text-foreground/80">{owner.name}</span>
        {/if}
      </span>
    {:else if company !== null}
      <span class="text-foreground/80">{company}</span>
    {/if}
    {#if led}
      {@render dot()}
    {/if}
    {#if row.from.href !== null && row.from.kind !== "memory"}
      {@const kind = row.from.kind}
      {@const external = isExternalSource(row.from)}
      <a
        href={row.from.href}
        target={external ? "_blank" : undefined}
        rel={external ? "noreferrer noopener" : undefined}
        title={row.from.description}
        class={META_LINK}
        onclick={() => onopen(kind)}
      >
        <span class="truncate">{row.from.label}</span>
        <ArrowUpRight class="size-3 shrink-0" aria-hidden="true" />
      </a>
    {:else}
      <span class="min-w-0 truncate">{row.from.label}</span>
    {/if}
    {#if row.due !== null}
      {@render dot()}
      <span>{m.calls_recap_due({ date: formatRecapDue(row.due, true) })}</span>
    {/if}
    {#if row.overdue}
      {@render dot()}
      <span class="font-medium text-foreground/80">{m.calls_recap_debrief_overdue()}</span>
    {/if}
    {#if row.side === "them" && (onkeep || row.phase === "done")}
      {@render action()}
    {/if}
  </div>
</li>
