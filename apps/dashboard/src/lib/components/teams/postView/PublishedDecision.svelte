<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { DecisionPost, PublishedDecisionRecord } from "./types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Gavel from "@lucide/svelte/icons/gavel";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import { MaybeStaticContent } from "@reintersect/tiptap-svelte";
  import { Button, Dropdown } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";
  import DecisionCardFooter from "./DecisionCardFooter.svelte";

  interface Props {
    post: DecisionPost;
    decision: PublishedDecisionRecord;
    isPending: boolean;
    isFailed: boolean;
    decisionsEnabled: boolean;
    onRetry: () => void;
    onResolveAgain: () => void;
  }

  const { post, decision, isPending, isFailed, decisionsEnabled, onRetry, onResolveAgain }: Props =
    $props();
</script>

<div
  {...testIdProps("decisionBlock")}
  class="flex flex-col rounded-xl border border-border bg-card px-6 pt-5 [container-type:inline-size]"
>
  <div class="flex items-center gap-2 text-muted-foreground">
    <Gavel class="size-3.5" />
    <p class="text-[11px] font-semibold uppercase tracking-[0.09em]">Decision</p>
    {#if decisionsEnabled}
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
            {...testIdProps("decideAgainItem")}
            disabled={isPending}
            onSelect={onResolveAgain}
          >
            {#if isPending}
              <LoaderCircle class="mr-2 size-4 animate-spin" />
            {:else}
              <RefreshCw class="mr-2 size-4" />
            {/if}
            Resolve again
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Root>
    {/if}
  </div>

  <h2
    {...testIdProps("decisionTitle")}
    class="mt-3 text-[21px] font-semibold leading-[1.3] tracking-[-0.022em] text-foreground [text-wrap:pretty]"
  >
    {decision.titleText}
  </h2>

  <MaybeStaticContent
    content={decision.document as JSONContent}
    memoKey={`${decision.id}:${decision.createdAt}`}
    type="decisions"
    config={{ autofocus: false }}
    class="mt-2.5"
  />

  <DecisionCardFooter {post} {decision} {isPending} {isFailed} {decisionsEnabled} {onRetry} />
</div>
