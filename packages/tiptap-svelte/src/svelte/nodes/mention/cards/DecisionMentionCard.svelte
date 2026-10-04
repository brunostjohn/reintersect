<script lang="ts">
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import HistoryIcon from "@lucide/svelte/icons/history";
  import { m } from "@reintersect/copy/messages";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import { cn } from "@reintersect/ui/utils";
  import PreviewExcerpt from "#svelte/preview/PreviewExcerpt.svelte";

  interface Contributor {
    id: string;
    name?: string;
    loading?: boolean;
    imageUrl?: string;
    imageSrcset?: string;
  }

  interface Props {
    circleName?: string | null;
    circleEmoji?: string | null;
    circleHref?: string;
    parentTitle?: string;
    title: string;
    content?: unknown;
    createdAt: number;
    supersededAt?: number | null;
    status: "current" | "superseded" | "removed";
    replyCount?: number;
    contributors?: readonly Contributor[];
    currentResolverName?: string;
    onopen: () => void;
    oncurrent?: () => void;
    variant?: "panel" | "inline";
  }

  const {
    circleName,
    circleEmoji,
    circleHref,
    parentTitle,
    title,
    content,
    createdAt,
    supersededAt = null,
    status,
    replyCount,
    contributors = [],
    currentResolverName,
    onopen,
    oncurrent,
    variant = "panel",
  }: Props = $props();

  const timestamp = useTimestamp(() => ({ time: new Date(createdAt), live: false }));
  const historical = $derived(status !== "current");
  const supersededDate = $derived(
    supersededAt == null
      ? ""
      : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(
          new Date(supersededAt),
        ),
  );
  const currentActionLabel = $derived(
    currentResolverName
      ? m.mentions_decision_card_replaced_by({ name: currentResolverName })
      : m.circles_decision_viewer_view_current(),
  );

  const SEGMENT_CLASS =
    "-mx-1.5 -my-1 rounded-md px-1.5 py-1 no-underline transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none";
  const BODY_OFFSET_CLASS = { panel: "mt-2", inline: "" } as const;
  const AVATAR_RING_CLASS = {
    panel: "ring-primary-foreground",
    inline: "ring-[color:var(--thread-surface,hsl(var(--background)))]",
  } as const;
</script>

<div class="flex flex-col gap-2.5 px-4 pb-3 pt-3.5">
  <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
    {#if variant === "inline"}
      <span class="text-xs font-medium text-muted-foreground">{m.common_labels_decision()}</span>
    {:else if circleHref}
      <a href={circleHref} class="flex min-w-0 items-center gap-1.5 {SEGMENT_CLASS}">
        <span class="select-none text-[11px] leading-none">{circleEmoji ?? "#"}</span>
        <span class="min-w-0 truncate font-medium">{circleName}</span>
      </a>
    {:else}
      <div class="flex min-w-0 items-center gap-1.5 {SEGMENT_CLASS}">
        <span class="select-none text-[11px] leading-none">{circleEmoji ?? "#"}</span>
        <span class="min-w-0 truncate font-medium">{circleName}</span>
      </div>
    {/if}
    {#if historical}
      <span
        class="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap text-muted-foreground/70"
      >
        <HistoryIcon class="size-3" aria-hidden="true" />
        {#if status === "removed"}
          {m.circles_decision_viewer_removed()}
        {:else}
          {m.common_labels_superseded()}
          {#if supersededDate}
            {supersededDate}
          {/if}
        {/if}
      </span>
    {:else}
      <time class="ml-auto shrink-0 select-none whitespace-nowrap text-muted-foreground/70">
        {timestamp.time}
      </time>
    {/if}
  </div>

  <button
    type="button"
    class="block w-full text-left {SEGMENT_CLASS}"
    aria-label={m.mentions_decision_card_open_label({ title })}
    onclick={onopen}
  >
    {#if variant === "panel"}
      <p class="truncate text-[13px] leading-[1.35] text-muted-foreground">{parentTitle}</p>
    {/if}
    <div class={cn("flex gap-2.5", BODY_OFFSET_CLASS[variant])}>
      <div
        class="w-[3px] shrink-0 self-stretch rounded-full {historical ? 'bg-muted' : 'bg-brand-600'}"
      ></div>
      <div class="min-w-0">
        <p
          class="[text-wrap:pretty] text-[15px] font-medium leading-[1.3] {historical
            ? 'text-foreground/70 dark:text-[hsl(240_5%_72%)]'
            : 'text-foreground'}"
        >
          {title}
        </p>
        {#if content != null}
          <PreviewExcerpt
            {content}
            class="mt-1.5 text-[13px] leading-[1.5] {historical
              ? 'text-muted-foreground/70'
              : 'text-muted-foreground'} [&>p]:line-clamp-2 [&>p]:max-h-[39px] [&>p]:[mask-image:none]"
          />
        {/if}
      </div>
    </div>
  </button>

  <div
    class="flex min-w-0 items-center gap-[7px] whitespace-nowrap text-xs text-muted-foreground/80"
  >
    {#if contributors.length > 0}
      <div class="flex shrink-0 items-center pl-[5px]">
        {#each contributors.slice(0, 3) as contributor (contributor.id)}
          <FacehashAvatar
            id={contributor.id}
            name={contributor.name ?? ""}
            loading={contributor.loading}
            imageUrl={contributor.imageUrl}
            srcset={contributor.imageSrcset}
            sizes="16px"
            class={cn("-ml-[5px] size-4 shrink-0 ring-[1.5px]", AVATAR_RING_CLASS[variant])}
          />
        {/each}
      </div>
    {/if}
    <p class="min-w-0 flex-1 truncate">
      {#if replyCount === undefined}
        {m.mentions_decision_card_based_on_replies_from()}
        <span class="font-medium text-muted-foreground"
          >{m.circles_decision_footer_contributors({ count: contributors.length })}</span
        >
      {:else}
        {m.circles_decision_footer_based_on()}
        <span class="font-medium text-muted-foreground"
          >{m.common_counts_replies({ count: replyCount })}</span
        >
        {m.circles_decision_footer_from()}
        <span class="font-medium text-muted-foreground"
          >{m.circles_decision_footer_contributors({ count: contributors.length })}</span
        >
      {/if}
    </p>
    {#if status === "superseded" && oncurrent}
      <button
        type="button"
        class="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-brand-600 transition-colors hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-brand-400 dark:hover:text-brand-300"
        aria-label={currentActionLabel}
        onclick={() => oncurrent?.()}
      >
        {currentActionLabel}
        <ArrowRight class="size-[11px]" aria-hidden="true" />
      </button>
    {/if}
  </div>
</div>
