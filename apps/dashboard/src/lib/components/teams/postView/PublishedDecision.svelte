<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Gavel from "@lucide/svelte/icons/gavel";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Trash from "@lucide/svelte/icons/trash";
  import { MaybeStaticContent, provideDecisionUpdatedAt } from "@reintersect/tiptap-svelte";
  import { Button, cn, Dropdown } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";
  import DecisionCardFooter from "./DecisionCardFooter.svelte";
  import DecisionRunStatus from "./DecisionRunStatus.svelte";
  import { useDecisionBlockContext } from "./decisionBlockContext.svelte";

  interface Props {
    embedded?: boolean;
  }

  const { embedded = false }: Props = $props();

  const view = useDecisionBlockContext();
  const decision = $derived.by(() => {
    const current = view.decision;
    if (current === null) throw new Error("Published decision is unavailable");

    return current;
  });

  provideDecisionUpdatedAt(() => decision.updatedAt);
</script>

<div class={cn("flex flex-col", !embedded && "[container-type:inline-size]")}>
  {#if !embedded && view.dockedStatus}
    <DecisionRunStatus docked />
  {/if}

  <div
    {...testIdProps("decisionBlock")}
    class={cn(
      "flex flex-col px-6 pt-5 transition-opacity motion-reduce:transition-none",
      !embedded && "rounded-xl border border-border bg-card",
      !embedded && view.dockedStatus && "rounded-t-none border-t-0",
      view.updating && "opacity-80",
    )}
  >
    <div class="flex items-center gap-2 text-muted-foreground">
      <Gavel class="size-3.5" />
      <p class="text-xs font-semibold uppercase tracking-[0.09em]">Decision</p>
      {#if view.enabled}
        <Dropdown.Root>
          <Dropdown.Trigger>
            {#snippet child({ props })}
              <Button
                {...props}
                {...testIdProps("decisionActionsButton")}
                variant="ghost"
                size="icon"
                class="-my-1.5 ml-auto size-7 text-muted-foreground hover:text-foreground"
                aria-label="Decision actions"
              >
                <Ellipsis class="size-4" />
              </Button>
            {/snippet}
          </Dropdown.Trigger>
          <Dropdown.Content align="end">
            <Dropdown.Item
              {...testIdProps("updateDecisionItem")}
              disabled={view.updating}
              onSelect={() => view.update()}
            >
              {#if view.updating}
                <LoaderCircle class="mr-2 size-4 animate-spin motion-reduce:animate-none" />
              {:else}
                <RefreshCw class="mr-2 size-4" />
              {/if}
              Update decision
            </Dropdown.Item>
            <Dropdown.Separator />
            <Dropdown.Item
              class="text-destructive"
              disabled={view.removing}
              onSelect={() => view.requestRemove()}
            >
              <Trash class="mr-2 size-4" />
              Remove decision
            </Dropdown.Item>
          </Dropdown.Content>
        </Dropdown.Root>
      {/if}
    </div>

    <h2
      {...testIdProps("decisionTitle")}
      class="mt-3 text-[19px] font-semibold leading-[1.35] tracking-[-0.018em] text-foreground [text-wrap:pretty]"
    >
      {decision.titleText}
    </h2>

    <MaybeStaticContent
      content={decision.document as JSONContent}
      memoKey={`${decision.id}:${decision.updatedAt}`}
      type="decisions"
      config={{ autofocus: false }}
      class="mt-2.5"
    />

    <DecisionCardFooter {decision} />
  </div>
</div>
