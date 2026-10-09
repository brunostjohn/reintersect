<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Globe from "@lucide/svelte/icons/globe";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Trash from "@lucide/svelte/icons/trash";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dropdown } from "@reintersect/ui";
  import PublicLinkChip from "$lib/components/publicLinks/PublicLinkChip.svelte";
  import { testIdProps } from "$lib/utils";
  import DecisionContent from "./DecisionContent.svelte";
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
  const publicLink = $derived(view.publicLink);
</script>

<div class={cn("flex flex-col", !embedded && "[container-type:inline-size]")}>
  {#if !embedded && view.dockedStatus}
    <DecisionRunStatus docked />
  {/if}

  <div
    {...testIdProps("decisionBlock")}
    class={cn(
      "flex flex-col px-4 pt-3.5 pb-1 transition-opacity motion-reduce:transition-none",
      !embedded && "rounded-xl border border-border bg-card",
      !embedded && view.dockedStatus && "rounded-t-none border-t-0",
      view.updating && "opacity-80",
    )}
  >
    <DecisionContent {decision}>
      {#snippet actions()}
        {#if publicLink?.shared}
          <PublicLinkChip
            kind="decision"
            size="inline"
            onOpen={publicLink.shareable ? () => publicLink.open("decision_chip") : undefined}
          />
        {/if}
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
                  aria-label={m.circles_decision_actions_label()}
                  disabled={view.loading}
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
                {m.circles_post_actions_update_decision()}
              </Dropdown.Item>
              {#if publicLink?.shareable}
                <Dropdown.Item onSelect={() => publicLink.open("decision_menu")}>
                  <Globe class="mr-2 size-4" />
                  {m.public_links_menu_share()}
                </Dropdown.Item>
              {/if}
              <Dropdown.Separator />
              <Dropdown.Item
                class="text-destructive"
                disabled={view.removing}
                onSelect={() => view.requestRemove()}
              >
                <Trash class="mr-2 size-4" />
                {m.circles_remove_decision_action()}
              </Dropdown.Item>
            </Dropdown.Content>
          </Dropdown.Root>
        {/if}
      {/snippet}
    </DecisionContent>
  </div>
</div>
