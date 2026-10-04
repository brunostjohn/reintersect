<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PollResponse, PollSnapshot } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Settings2 from "@lucide/svelte/icons/settings-2";
  import { m } from "@reintersect/copy/messages";
  import { syncShimmerPhase } from "@reintersect/ui/attachments";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { cn } from "@reintersect/ui/utils";
  import { cubicOut } from "svelte/easing";
  import { fade } from "svelte/transition";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import { deadlineLabel } from "./deadline";
  import { reveal } from "./reveal";
  import {
    POLL_FOOTER_BUTTON_CLASS,
    POLL_FRAME_CLASS,
    POLL_ROW_CLASS,
    POLL_RULE_CLASS,
  } from "./visual";

  interface Props {
    snapshot: PollSnapshot;
    memberId?: string;
    interactive?: boolean;
    loading?: boolean;
    pending?: boolean;
    error?: string;
    onSelect?: (optionIds: string[]) => void;
    settings?: Snippet;
    notice?: Snippet;
  }

  const {
    snapshot,
    memberId,
    interactive = false,
    loading = false,
    pending = false,
    error,
    onSelect,
    settings,
    notice,
  }: Props = $props();

  const hydration = useContentHydration();

  let panel = $state<"responses" | "settings">();
  let choices = $state<HTMLFieldSetElement>();
  const { attrs, votes, closed } = $derived(snapshot);
  const selected = $derived(
    votes
      .filter((vote) => vote.memberId === (memberId ?? snapshot.memberId))
      .map((vote) => vote.optionId),
  );
  const respondents = $derived(new Set(votes.map((vote) => vote.memberId)).size);
  const results = $derived(
    attrs.options.map((option) => {
      const voters = votes.filter((vote) => vote.optionId === option.id);
      const percent = respondents > 0 ? Math.round((voters.length / respondents) * 100) : 0;
      return { option, voters, percent };
    }),
  );
  const leading = $derived(Math.max(0, ...results.map((result) => result.voters.length)));
  const showSettings = $derived(settings !== undefined || snapshot.isAuthor === true);
  const change = (optionId: string, checked: boolean) => {
    if (!attrs.allowMultiple) {
      onSelect?.([optionId]);
      return;
    }
    onSelect?.(checked ? [...selected, optionId] : selected.filter((id) => id !== optionId));
  };
  const toggle = (next: "responses" | "settings") => {
    panel = panel === next ? undefined : next;
  };
  const arrive = (_node: Element) => {
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    return {
      duration: 180,
      easing: cubicOut,
      css: (t: number) =>
        still ? `opacity: ${t}` : `opacity: ${t}; transform: scale(${0.7 + t * 0.3})`,
    };
  };

  $effect(() => {
    if (pending || !choices) return;
    for (const input of choices.querySelectorAll("input")) {
      input.checked = selected.includes(input.value);
    }
  });
</script>

{#snippet stack(voters: readonly PollResponse[])}
  <span
    class={cn("flex items-center -space-x-1.5", voters.length > 0 && "mr-2")}
    aria-hidden="true"
  >
    {#each voters.slice(0, 3) as vote (vote.memberId)}
      <span class="flex rounded-full" in:arrive>
        <FacehashAvatar
          id={vote.memberId}
          name={vote.name}
          imageUrl={vote.imageUrl}
          class="size-5 shrink-0 rounded-full text-[9px] ring-[1.5px] ring-[var(--thread-surface,hsl(var(--background)))]"
        />
      </span>
    {/each}
    {#if voters.length > 3}
      <span
        class="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-medium leading-none text-muted-foreground ring-[1.5px] ring-[var(--thread-surface,hsl(var(--background)))]"
        >+{voters.length - 3}</span
      >
    {/if}
  </span>
{/snippet}

<section
  id={`poll-${attrs.id}`}
  data-type="poll"
  data-poll-id={attrs.id}
  data-poll={JSON.stringify(attrs)}
  data-anchor-skip
  class={cn(POLL_FRAME_CLASS, "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
  aria-label={attrs.question || m.editor_poll_title()}
  tabindex="-1"
>
  {#if notice}
    <div
      class="flex flex-col items-start gap-1 px-4 py-2.5 text-[13px] leading-[1.4] {POLL_RULE_CLASS} border-b"
    >
      {@render notice()}
    </div>
  {/if}
  <header class="px-4 pb-3 pt-3.5">
    <h3 class="m-0 break-words text-[15px] font-medium leading-[1.3] text-foreground">
      {attrs.question || m.editor_poll_question_placeholder()}
    </h3>
    <p class="m-0 mt-1 text-[13px] leading-[1.4] text-muted-foreground">
      {#if closed}
        <span class="font-medium text-foreground/85">{m.editor_poll_closed()}</span>
      {:else}
        {attrs.allowMultiple ? m.editor_poll_multiple_hint() : m.editor_poll_selection_hint()}
        {#if attrs.closesAt}
          <span aria-hidden="true">·</span>
          <time class="tabular-nums" datetime={new Date(attrs.closesAt).toISOString()}
            >{m.editor_poll_closes({
              date: deadlineLabel(attrs.closesAt, hydration.current),
            })}</time
          >
        {/if}
      {/if}
    </p>
  </header>
  <fieldset
    bind:this={choices}
    disabled={!interactive || closed || loading}
    class="m-0 min-w-0 space-y-1.5 border-0 px-4 pb-4 pt-0"
    aria-label={attrs.question}
  >
    {#each results as { option, voters, percent } (option.id)}
      {@const checked = selected.includes(option.id)}
      {@const won = closed && voters.length > 0 && voters.length === leading}
      <label
        class={cn(
          POLL_ROW_CLASS,
          "overflow-hidden transition-[background-color,box-shadow] duration-150 has-[input:enabled]:cursor-pointer has-[input:enabled]:hover:bg-foreground/[0.07]",
          "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
          checked && "ring-1 ring-inset ring-foreground/20",
        )}
      >
        <span
          class={cn(
            "pointer-events-none absolute inset-0 origin-left transition-[transform,background-color] duration-[260ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-[background-color]",
            checked || won ? "bg-foreground/[0.1]" : "bg-foreground/[0.06]",
          )}
          style:transform={`scaleX(${percent / 100})`}
          aria-hidden="true"
        ></span>
        <span class="relative grid size-4 shrink-0 place-items-center">
          <input
            type={attrs.allowMultiple ? "checkbox" : "radio"}
            name={`poll-${attrs.id}`}
            value={option.id}
            {checked}
            class={cn(
              "peer absolute inset-0 m-0 cursor-[inherit] appearance-none border border-foreground/35 bg-transparent transition-colors focus-visible:outline-none",
              "checked:border-foreground checked:bg-foreground disabled:border-foreground/20 disabled:checked:border-foreground/55 disabled:checked:bg-foreground/55",
              attrs.allowMultiple ? "rounded-[4px]" : "rounded-full",
            )}
            onchange={(event) => change(option.id, event.currentTarget.checked)}
          >
          {#if attrs.allowMultiple}
            <Check
              class="pointer-events-none relative size-3 scale-50 text-background opacity-0 transition-[opacity,transform] duration-150 ease-out peer-checked:scale-100 peer-checked:opacity-100 motion-reduce:scale-100"
              strokeWidth={3}
              aria-hidden="true"
            />
          {:else}
            <span
              class="pointer-events-none relative size-1.5 scale-50 rounded-full bg-background opacity-0 transition-[opacity,transform] duration-150 ease-out peer-checked:scale-100 peer-checked:opacity-100 motion-reduce:scale-100"
              aria-hidden="true"
            ></span>
          {/if}
        </span>
        <span
          class={cn("relative min-w-0 flex-1 break-words text-foreground", won && "font-medium")}
          >{option.label}</span
        >
        <span
          class={cn(
            "relative flex shrink-0 items-center text-[13px] tabular-nums",
            checked || won ? "text-foreground/85" : "text-muted-foreground",
          )}
        >
          {@render stack(voters)}
          <span
            >{loading
              ? m.editor_poll_unknown_count()
              : m.editor_poll_votes({ count: voters.length })}</span
          >
        </span>
      </label>
    {/each}
  </fieldset>
  <footer
    class="flex min-h-10 flex-wrap items-center gap-x-1 gap-y-1 border-t px-2.5 py-1 text-[13px] text-muted-foreground {POLL_RULE_CLASS}"
  >
    <span
      class={cn("px-1.5 tabular-nums", loading && "shimmer")}
      aria-live="polite"
      {@attach loading ? syncShimmerPhase : undefined}
      >{loading
        ? m.editor_poll_loading()
        : m.editor_poll_respondents({ count: respondents })}</span
    >
    {#if respondents > 0 || panel === "responses"}
      <button
        type="button"
        class={POLL_FOOTER_BUTTON_CLASS}
        in:fade={{ duration: 150 }}
        aria-expanded={panel === "responses"}
        aria-controls={`poll-${attrs.id}-responses`}
        disabled={!interactive || loading}
        onclick={() => toggle("responses")}
      >
        {m.editor_poll_voters()}
        <ChevronDown
          class={cn(
            "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
            panel === "responses" && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>
    {/if}
    <span class="ml-auto flex items-center gap-1">
      {#if selected.length > 0 && !closed}
        <button
          type="button"
          class={POLL_FOOTER_BUTTON_CLASS}
          in:fade={{ duration: 150 }}
          disabled={!interactive}
          onclick={() => onSelect?.([])}
        >
          {m.editor_poll_remove_vote()}
        </button>
      {/if}
      {#if showSettings}
        <button
          type="button"
          class={cn(POLL_FOOTER_BUTTON_CLASS, "size-7 justify-center px-0 [@media(pointer:coarse)]:size-10")}
          aria-label={m.editor_poll_settings()}
          title={m.editor_poll_settings()}
          aria-expanded={panel === "settings"}
          aria-controls={`poll-${attrs.id}-settings`}
          disabled={!settings}
          onclick={() => toggle("settings")}
        >
          <Settings2 class="size-4" aria-hidden="true" />
        </button>
      {/if}
    </span>
  </footer>
  {#if panel === "responses"}
    <div
      id={`poll-${attrs.id}-responses`}
      transition:reveal
      class="border-t px-4 py-3 text-[13px] leading-[1.4] {POLL_RULE_CLASS}"
    >
      {#if respondents === 0}
        <p class="m-0 text-muted-foreground">{m.editor_poll_empty()}</p>
      {:else}
        <dl class="m-0 space-y-2">
          {#each results as { option, voters } (option.id)}
            {#if voters.length > 0}
              <div class="flex min-w-0 flex-col gap-0.5 @md:flex-row @md:gap-4">
                <dt class="min-w-0 break-words text-muted-foreground @md:w-48 @md:shrink-0">
                  {option.label}
                </dt>
                <dd class="m-0 min-w-0 flex-1 break-words text-foreground/85">
                  {voters.map((vote) => vote.name).join(", ")}
                </dd>
              </div>
            {/if}
          {/each}
        </dl>
      {/if}
    </div>
  {:else if panel === "settings" && settings}
    <div
      id={`poll-${attrs.id}-settings`}
      transition:reveal
      class="border-t px-4 py-3 {POLL_RULE_CLASS}"
    >
      {@render settings()}
    </div>
  {/if}
  {#if error}
    <p role="alert" class="m-0 border-t px-4 py-2 text-[13px] text-destructive {POLL_RULE_CLASS}">
      {error}
    </p>
  {/if}
</section>
