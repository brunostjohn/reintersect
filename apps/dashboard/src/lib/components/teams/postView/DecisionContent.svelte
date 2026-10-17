<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import type { PublishedDecisionRecord } from "./types";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { m } from "@reintersect/copy/messages";
  import { MaybeStaticContent, READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui/utils";
  import { DecisionResources } from "$lib/components/teams/postView/resources";
  import { testIdProps } from "$lib/utils";
  import DecisionCardFooter from "./DecisionCardFooter.svelte";

  interface Props {
    decision: PublishedDecisionRecord;
    actions?: Snippet;
    superseded?: boolean;
  }

  const { decision, actions, superseded = false }: Props = $props();

  let contentElement = $state<HTMLDivElement>();
</script>

<div
  class={cn("flex items-center gap-2 text-muted-foreground", superseded && "dark:text-[hsl(240_5%_50%)]")}
>
  <Gavel class="size-3.5" />
  <p class="text-[11px] font-semibold uppercase tracking-[0.08em]">{m.common_labels_decision()}</p>
  {@render actions?.()}
</div>

<h2
  {...testIdProps("decisionTitle")}
  class={cn("mt-2.5 text-[17px] font-semibold leading-[1.35] tracking-[-0.018em] text-foreground [text-wrap:pretty]", superseded && "text-foreground/75 dark:text-[hsl(240_5%_74%)]")}
>
  {decision.titleText}
</h2>

<div
  bind:this={contentElement}
  class={cn(superseded && "text-muted-foreground dark:text-[hsl(240_5%_56%)] dark:[--muted-foreground:240_5%_56%] dark:[--foreground:240_5%_70%] dark:[--muted:240_4%_12%]")}
>
  <MaybeStaticContent
    content={decision.document as JSONContent}
    memoKey={`${decision.id}:${decision.updatedAt}`}
    type="decisions"
    config={READ_ONLY_RICH_TEXT_CONFIG}
    class="mt-2 text-[14.5px]"
  />
</div>

<DecisionResources
  decisionId={decision.id}
  postId={decision.postId}
  resources={decision.resources}
  document={decision.document as JSONContent}
  {contentElement}
/>

<DecisionCardFooter {decision} />
