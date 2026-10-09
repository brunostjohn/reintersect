<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ViewDecision } from "./types";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { m } from "@reintersect/copy/messages";
  import MaybeStaticContent from "@reintersect/tiptap-svelte/components/MaybeStaticContent";
  import { READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte/readOnlyConfigs";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option, pipe, Record } from "effect";
  import ViewerAvatar from "./ViewerAvatar.svelte";
  import ViewerFaceStack from "./ViewerFaceStack.svelte";
  import ViewerTimestamp from "./ViewerTimestamp.svelte";
  import { useViewerContent } from "./viewerContentStore.svelte";
  import { viewerDocument } from "./viewerDocument";

  interface Props {
    decision: ViewDecision;
    variant?: "card" | "page";
    subtitle?: Snippet;
  }

  const { decision, variant = "card", subtitle }: Props = $props();

  const OWNER_STACK = 3;

  const titleId = $props.id();
  const viewer = useViewerContent();

  const page = $derived(variant === "page");

  const resource = $derived(
    pipe(
      Option.fromNullable(viewer),
      Option.flatMap(({ resources }) => Record.get(resources.decisions, decision.id)),
      Option.getOrUndefined,
    ),
  );
  const body = $derived(
    viewer && resource
      ? viewerDocument({
          content: resource.document,
          hasFile: (fileId) => Record.has(viewer.resources.files, fileId),
        })
      : undefined,
  );
  const owners = $derived(resource?.owners ?? []);
  const ownerNames = $derived(
    Array.join(
      Array.map(owners, ({ name }) => name),
      ", ",
    ),
  );
</script>

<section
  id="decision"
  aria-labelledby={titleId}
  class={cn(
    "flex scroll-mt-6 flex-col [container-type:inline-size]",
    !page && "rounded-xl border border-border bg-card px-4 pb-4 pt-3.5",
  )}
>
  <div class="flex items-center gap-2 text-muted-foreground">
    <Gavel class="size-3.5 shrink-0" aria-hidden="true" />
    <svelte:element
      this={page ? "p" : "h2"}
      id={page ? undefined : titleId}
      class="text-[11px] font-semibold uppercase leading-none tracking-[0.08em]"
    >
      {m.connect_viewer_decision_title()}
    </svelte:element>
    <ViewerTimestamp time={decision.resolvedAt} size="xs" class="ml-auto" />
  </div>
  {#if page}
    <h1 id={titleId} class="mt-3 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
      {decision.title}
    </h1>
    {#if subtitle}
      <p class="mt-2 line-clamp-2 text-pretty text-[13px] leading-5 text-muted-foreground">
        {@render subtitle()}
      </p>
    {/if}
  {:else}
    <p
      class="mt-2.5 text-[17px] font-semibold leading-[1.35] tracking-[-0.018em] text-foreground [text-wrap:pretty]"
    >
      {decision.title}
    </p>
  {/if}
  {#if body}
    <MaybeStaticContent
      content={body}
      memoKey={`connect-view:decision:${decision.id}`}
      type="decisions"
      config={READ_ONLY_RICH_TEXT_CONFIG}
      class={page ? "mt-4 text-base" : "mt-2 text-[14.5px]"}
    />
  {:else if decision.summary !== ""}
    <p
      class={cn(
        "whitespace-pre-line leading-relaxed text-muted-foreground [text-wrap:pretty]",
        page ? "mt-4 text-base" : "mt-2 text-[14.5px]",
      )}
    >
      {decision.summary}
    </p>
  {/if}
  {#if owners.length > 0}
    <div class="mt-4 flex min-w-0 items-center gap-2.5 border-t border-border/70 pt-3">
      <ViewerFaceStack faces={owners} keyOf={({ id }) => id} size="sm" limit={OWNER_STACK}>
        {#snippet face(owner, slot)}
          <ViewerAvatar author={owner} sizes={slot.sizes} class={slot.class} />
        {/snippet}
      </ViewerFaceStack>
      <p class="min-w-0 truncate text-[12.5px] leading-5 text-muted-foreground">
        {m.connect_viewer_decision_owners({ names: ownerNames })}
      </p>
    </div>
  {/if}
</section>
