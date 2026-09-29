<script module lang="ts">
  import type { DecisionResource, ResourceRow } from "./types";
  import { connectorResourceRow } from "./resourceRows";

  const OPEN_ROW_LIMIT = 8;

  const httpUrl = (url: string | null | undefined) =>
    url != null && /^https?:\/\//i.test(url) ? url : null;

  const decisionResourceRow = (resource: DecisionResource): ResourceRow => ({
    ...connectorResourceRow({
      provider: resource.provider,
      externalRef: resource.externalRef,
      resource: resource.resource,
      group: "linked",
      chip: resource.citationCount > 0 ? "cited" : "linked",
    }),
    title: resource.resource?.title ?? resource.label,
    url: httpUrl(resource.resource?.url) ?? httpUrl(resource.url),
    synced: true,
  });
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Link2 from "@lucide/svelte/icons/link-2";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn } from "@reintersect/ui";
  import { analytics } from "$lib/analytics";
  import { createCollapsiblePresence } from "$lib/components/agents/parts/collapsiblePresence.svelte";
  import { testIdProps } from "$lib/utils";
  import DecisionResourceEvidence from "./DecisionResourceEvidence.svelte";
  import {
    decisionResourceStatements,
    navigateToDecisionStatement,
  } from "./decisionResourceStatements";
  import PostResourceRow from "./PostResourceRow.svelte";

  interface Props {
    decisionId: string;
    postId: string;
    resources: readonly DecisionResource[];
    document: JSONContent;
    contentElement?: HTMLElement;
    open?: boolean;
  }

  let {
    decisionId,
    postId,
    resources,
    document,
    contentElement,
    open = $bindable(),
  }: Props = $props();

  const statements = $derived(decisionResourceStatements(document));
  const rows = $derived(
    resources.map((resource) => ({
      resource,
      row: decisionResourceRow(resource),
      statements: statements.filter((statement) =>
        statement.sources.some((source) => source.ref === resource.externalRef),
      ),
    })),
  );
  const total = $derived(rows.length);
  const heading = $derived(
    total > 1 ? m.circles_resources_heading_count({ count: total }) : m.circles_resources_heading(),
  );

  let animated = $state(false);
  const isOpen = $derived(open ?? total <= OPEN_ROW_LIMIT);
  const presence = createCollapsiblePresence(() => isOpen);

  const toggle = (next: boolean) => {
    animated = true;
    open = next;
  };

  const trackClick = (row: ResourceRow) =>
    analytics.capture("decision_resource_clicked", {
      decision_id: decisionId,
      post_id: postId,
      provider: row.provider,
      cited: row.chip === "cited",
    });
</script>

{#if total > 0}
  <Collapsible.Root
    open={isOpen}
    onOpenChange={toggle}
    class="group/decision-resources @container mt-3"
    {...testIdProps("decisionResourcesBlock")}
  >
    <Collapsible.Trigger
      class="flex cursor-pointer items-center gap-1.5 py-1 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Link2 class="size-3.5 shrink-0" aria-hidden="true" />
      <span>{heading}</span>
      <ChevronDown
        class="size-3.5 shrink-0 transition-transform group-data-[state=open]/decision-resources:rotate-180 motion-reduce:transition-none"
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
          {#each rows as entry (entry.row.externalRef)}
            <PostResourceRow
              row={entry.row}
              canManage={false}
              onopen={trackClick}
              onunlink={() => undefined}
            >
              {#snippet trailing()}
                <DecisionResourceEvidence
                  resource={entry.resource}
                  statements={entry.statements}
                  {decisionId}
                  {postId}
                  onselect={(statement) => contentElement !== undefined && navigateToDecisionStatement(contentElement, statement)}
                />
              {/snippet}
            </PostResourceRow>
          {/each}
        </div>
      {/if}
    </Collapsible.Content>
  </Collapsible.Root>
{/if}
