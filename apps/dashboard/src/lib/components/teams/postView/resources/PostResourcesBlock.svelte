<script module lang="ts">
  import type { PostLinkRowData } from "./PostLinkResourceRow.svelte";
  import type { ResourceChipState } from "./resourceChip";
  import type { LinkedResource, PostResourceGroup, ResourceRow } from "./types";
  import {
    ConnectorResourceLinearDetailsSchema,
    connectorResourceLabel,
    referenceDetailsOfRecord,
  } from "@reintersect/effect/schema";
  import { connectorRecordOfRow } from "@reintersect/tiptap-svelte";
  import { Option, Schema } from "effect";

  const OPEN_ROW_LIMIT = 8;
  const capturedPosts = new Set<string>();
  const CHIP_STATES: Record<LinkedResource["boundBy"], ResourceChipState> = {
    dismissed: "linked",
    post: "linked",
    related: "related",
    tool: "linksHere",
    write_back: "commented",
  };

  const linearWorkflowState = (details: unknown) =>
    Option.match(Schema.decodeUnknownOption(ConnectorResourceLinearDetailsSchema)(details), {
      onNone: () => ({ stateType: null, stateColor: null }),
      onSome: (linear) =>
        linear.kind === "issue"
          ? { stateType: linear.stateType ?? null, stateColor: linear.stateColor ?? null }
          : { stateType: null, stateColor: null },
    });

  const referenceDetailsOf = (resource: LinkedResource["resource"]) =>
    resource
      ? Option.getOrUndefined(referenceDetailsOfRecord(connectorRecordOfRow(resource)))
      : undefined;

  const resourceRow = (resource: LinkedResource, group: PostResourceGroup): ResourceRow => ({
    provider: resource.provider,
    externalRef: resource.externalRef,
    url: resource.resource?.url ?? null,
    title: resource.resource?.title ?? connectorResourceLabel(resource.externalRef),
    savedTitle: resource.nodeTitle ?? null,
    state: resource.resource?.state ?? null,
    ...linearWorkflowState(resource.resource?.details),
    synced: resource.resource?.syncedAt !== null && resource.resource?.syncedAt !== undefined,
    details: referenceDetailsOf(resource.resource),
    group,
    chip: CHIP_STATES[resource.boundBy],
    reason: resource.reason,
  });

  type LedgerRow =
    | { readonly key: string; readonly kind: "resource"; readonly row: ResourceRow }
    | { readonly key: string; readonly kind: "link"; readonly row: PostLinkRowData };

  const resourceEntry = (row: ResourceRow): LedgerRow => ({
    key: `${row.group}:${row.externalRef}`,
    kind: "resource",
    row,
  });

  const linkEntry = (row: PostLinkRowData): LedgerRow => ({ key: row.id, kind: "link", row });
</script>

<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Link2 from "@lucide/svelte/icons/link-2";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn } from "@reintersect/ui";
  import { analytics } from "$lib/analytics";
  import { createCollapsiblePresence } from "$lib/components/agents/parts/collapsiblePresence.svelte";
  import { testIdProps } from "$lib/utils";
  import PostLinkResourceRow from "./PostLinkResourceRow.svelte";
  import PostResourceRow from "./PostResourceRow.svelte";

  interface Props {
    postId: string;
    linked: readonly LinkedResource[];
    related: readonly LinkedResource[];
    mentions?: readonly PostLinkRowData[];
    relatedPosts?: readonly PostLinkRowData[];
    canManage: boolean;
    onunlink: (row: ResourceRow) => void;
    onunlinkPost?: (row: PostLinkRowData) => void;
    onopenPost?: (row: PostLinkRowData) => void;
    open?: boolean;
  }

  let {
    postId,
    linked,
    related,
    mentions = [],
    relatedPosts = [],
    canManage,
    onunlink,
    onunlinkPost = () => undefined,
    onopenPost = () => undefined,
    open = $bindable(),
  }: Props = $props();

  const relatedGroup = $derived(
    [
      ...related.map((resource) => ({
        entry: resourceEntry(resourceRow(resource, "related")),
        score: resource.score ?? 0,
      })),
      ...relatedPosts.map((row) => ({ entry: linkEntry(row), score: row.score })),
    ]
      .sort((left, right) => right.score - left.score)
      .map(({ entry }) => entry),
  );
  const rows = $derived([
    ...linked.map((resource) => resourceEntry(resourceRow(resource, "linked"))),
    ...mentions.map(linkEntry),
    ...relatedGroup,
  ]);
  const total = $derived(rows.length);
  const heading = $derived(
    total > 1 ? m.circles_resources_heading_count({ count: total }) : m.circles_resources_heading(),
  );

  let decision = $state<boolean>();
  let animated = $state(false);
  const isOpen = $derived(open ?? decision ?? false);
  const presence = createCollapsiblePresence(() => isOpen);

  const toggle = (next: boolean) => {
    animated = true;
    open = next;
  };

  const trackClick = (row: ResourceRow) =>
    analytics.capture("post_resource_clicked", {
      post_id: postId,
      group: row.group,
      provider: row.provider,
    });

  $effect(() => {
    if (decision !== undefined || total === 0) return;

    decision = total <= OPEN_ROW_LIMIT;
  });

  $effect(() => {
    if (total === 0 || capturedPosts.has(postId)) return;

    capturedPosts.add(postId);
    analytics.capture("post_resources_shown", {
      post_id: postId,
      linked_count: linked.length,
      related_count: related.length,
      mention_count: mentions.length,
      related_post_count: relatedPosts.length,
    });
  });
</script>

{#if decision !== undefined && total > 0}
  <Collapsible.Root
    open={isOpen}
    onOpenChange={toggle}
    class="group/resources @container -mt-2"
    {...testIdProps("postResourcesBlock")}
  >
    <Collapsible.Trigger
      class="flex cursor-pointer items-center gap-1.5 py-1 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Link2 class="size-3.5 shrink-0" aria-hidden="true" />
      <span>{heading}</span>
      <ChevronDown
        class="size-3.5 shrink-0 transition-transform group-data-[state=open]/resources:rotate-180 motion-reduce:transition-none"
      />
    </Collapsible.Trigger>

    <Collapsible.Content
      class={cn(
        "overflow-hidden",
        animated &&
          "data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down",
      )}
    >
      {#if presence.present}
        <div class="flex flex-col gap-1.5 pt-1">
          {#each rows as entry (entry.key)}
            {#if entry.kind === "resource"}
              <PostResourceRow row={entry.row} {canManage} onopen={trackClick} {onunlink} />
            {:else}
              <PostLinkResourceRow
                row={entry.row}
                {canManage}
                onopen={onopenPost}
                onunlink={onunlinkPost}
              />
            {/if}
          {/each}
        </div>
      {/if}
    </Collapsible.Content>
  </Collapsible.Root>
{/if}
