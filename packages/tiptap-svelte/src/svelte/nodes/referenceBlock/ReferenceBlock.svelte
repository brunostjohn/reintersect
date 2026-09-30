<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { ReferenceBlockAction } from "./types";
  import { stateLineOf } from "@reintersect/effect/referenceLines";
  import { externalRefOfTarget, snapshotOfReferenceDetails } from "@reintersect/effect/schema";
  import { Option } from "effect";
  import { useConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
  import { useReferenceCooldown } from "#svelte/nodes/externalReference/useReferenceCooldown.svelte.ts";
  import EmbedBlock from "#svelte/nodes/referenceBlock/embed/EmbedBlock.svelte";
  import { embedTargetOf, webDetailsOf } from "#svelte/nodes/referenceBlock/embed/frame.ts";
  import ReferenceBlockContent from "./ReferenceBlockContent.svelte";
  import ReferenceBlockError from "./ReferenceBlockError.svelte";
  import ReferenceBlockFooter from "./ReferenceBlockFooter.svelte";
  import ReferenceBlockFrame from "./ReferenceBlockFrame.svelte";
  import ReferenceBlockLinkFallback from "./ReferenceBlockLinkFallback.svelte";
  import ReferenceBlockMenu from "./ReferenceBlockMenu.svelte";
  import ReferenceBlockPlaceholder from "./ReferenceBlockPlaceholder.svelte";
  import ReferenceBlockRemoved from "./ReferenceBlockRemoved.svelte";
  import ReferenceBlockSkeleton from "./ReferenceBlockSkeleton.svelte";
  import ReferenceStateLine from "./ReferenceStateLine.svelte";
  import ReferenceWhy from "./ReferenceWhy.svelte";
  import { useReferenceContext } from "./useReferenceContext.svelte.ts";
  import WebBlockCard from "./WebBlockCard.svelte";

  interface Props {
    attrs: ExternalReferenceAttrs;
    editable?: boolean;
    selected?: boolean;
    onAction?: (action: ReferenceBlockAction) => void;
    class?: string;
  }

  const { attrs, editable = false, selected = false, onAction, class: className }: Props = $props();

  let visible = $state(false);
  let now = $state(Date.now());

  const reference = useConnectorReference(() => attrs, { preview: () => visible });
  const cooldown = useReferenceCooldown(() => reference.error);
  const context = useReferenceContext(() =>
    reference.target ? externalRefOfTarget(reference.target) : undefined,
  );

  const details = $derived(reference.navigationDetails ?? reference.details);
  const web = $derived(webDetailsOf(details));
  const embed = $derived(Option.getOrUndefined(embedTargetOf(attrs, details)));
  const title = $derived(reference.recordTitle || attrs.title || attrs.identifier);
  const branch = $derived.by(() => {
    if (reference.status === "loading" || reference.fetching) return "loading";
    if (reference.status === "removed") return "removed";
    if (reference.status === "ready" && details?.provider === "web") {
      return details.crawlStatus === "failed" ? "link" : "ready";
    }
    if (reference.status === "ready" && details) return "ready";
    if (reference.status === "error" || cooldown.active) return "error";

    return "placeholder";
  });

  const stateLine = $derived(details ? stateLineOf(details, new Date(now)) : null);
  const live = $derived(stateLine?.live === true);
  const snapshot = $derived(details ? snapshotOfReferenceDetails(details) : undefined);
  const authorName = $derived(snapshot?.authorName || snapshot?.authorLogin || undefined);
  const author = $derived(
    authorName ? { name: authorName, imageUrl: snapshot?.authorAvatarUrl ?? undefined } : undefined,
  );
  const at = $derived((snapshot?.externalUpdatedAt ?? snapshot?.externalCreatedAt)?.getTime());
  const excerpt = $derived.by(() => {
    const { row } = context;
    if (row?.status !== "ready" || !row.quote) return undefined;
    if (attrs.provider !== "granola" && attrs.provider !== "web") return undefined;

    return { text: row.quote, source: attrs.provider === "granola" ? "note" : "page" } as const;
  });

  const observeVisibility = (node: HTMLElement) => {
    if (typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
    });

    observer.observe(node);
    return () => observer.disconnect();
  };

  $effect(() => {
    if (!live) return;

    now = Date.now();
    const timer = setInterval(() => {
      now = Date.now();
    }, 1000);

    return () => clearInterval(timer);
  });
</script>

{#snippet embedMenu(triggerClass: string | undefined)}
  <ReferenceBlockMenu {reference} {onAction} {triggerClass} />
{/snippet}

{#snippet embedFallback()}
  <ReferenceBlockFrame {attrs} {selected} bare={web?.crawlStatus !== "ready"} class={className}>
    {#if web?.crawlStatus === "ready"}
      <WebBlockCard {reference} details={web} context={context.row} {editable} {onAction} />
    {:else if web}
      <ReferenceBlockLinkFallback {web} />
    {/if}
  </ReferenceBlockFrame>
{/snippet}

{#if embed}
  <div class="min-w-0" {@attach observeVisibility}>
    <EmbedBlock
      target={embed}
      {attrs}
      details={web}
      {editable}
      {selected}
      menu={embedMenu}
      fallback={embedFallback}
      class={className}
    />
  </div>
{:else}
  <ReferenceBlockFrame
    {attrs}
    {selected}
    bare={branch === "link"}
    class={className}
    data-reference-block-branch={branch}
    {@attach observeVisibility}
  >
    {#if branch === "loading"}
      <ReferenceBlockSkeleton />
    {:else if branch === "removed"}
      <ReferenceBlockRemoved {attrs} {title} />
    {:else if branch === "link" && details?.provider === "web"}
      <ReferenceBlockLinkFallback web={details} />
    {:else if branch === "ready" && details?.provider === "web"}
      <WebBlockCard {reference} {details} context={context.row} {editable} {onAction} />
    {:else if branch === "ready" && details}
      <div class="px-4 pb-4 pt-3.5">
        <ReferenceBlockContent
          {reference}
          {details}
          {editable}
          {excerpt}
          {now}
          stateText={stateLine?.text}
          {onAction}
        />
        {#if stateLine}
          <div class="mt-2.5">
            <ReferenceStateLine line={stateLine} {now} />
          </div>
        {/if}
        <div class="mt-3 empty:hidden">
          <ReferenceWhy context={context.row} quote={excerpt?.text} />
        </div>
      </div>
      {#if author}
        <ReferenceBlockFooter {author} {at} />
      {/if}
    {:else if branch === "error"}
      <ReferenceBlockError {reference} />
    {:else}
      <ReferenceBlockPlaceholder {attrs} />
    {/if}
  </ReferenceBlockFrame>
{/if}
