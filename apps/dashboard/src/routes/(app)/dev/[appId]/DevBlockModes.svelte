<script lang="ts">
  import type { IntegrationBlockPreview } from "@reintersect/backend/client";
  import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { IntegrationBlockNode } from "@reintersect/tiptap-svelte/integrationBlocks";
  import { Tabs } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";
  import DevStaticBlock from "./DevStaticBlock.svelte";

  type PlaygroundMode = "interactive" | "static" | "agent";

  interface Props {
    attrs: IntegrationBlockAttrs;
    preview: IntegrationBlockPreview;
    status: Snippet;
  }

  const { attrs, preview, status }: Props = $props();

  const agentNoun = useAgentNoun();

  const modes = $derived<ReadonlyArray<{ value: PlaygroundMode; label: string; hint: string }>>([
    {
      value: "interactive",
      label: m.apps_playground_mode_interactive(),
      hint: m.apps_playground_interactive_hint(),
    },
    {
      value: "static",
      label: m.apps_playground_mode_static(),
      hint: m.apps_playground_static_hint(),
    },
    {
      value: "agent",
      label: m.apps_playground_mode_agent({ agent: agentNoun.title }),
      hint: m.apps_playground_agent_hint({ agents: agentNoun.lowerPlural }),
    },
  ]);

  let mode = $state<PlaygroundMode>("interactive");
</script>

<Tabs.Root bind:value={mode} class="flex min-w-0 flex-col">
  <div class="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
    <Tabs.List aria-label={m.apps_playground_modes_label()} class="h-8 w-fit p-0.5">
      {#each modes as entry (entry.value)}
        <Tabs.Trigger value={entry.value} class="h-7 px-2.5 py-0 text-[13px]">
          {entry.label}
        </Tabs.Trigger>
      {/each}
    </Tabs.List>
    {@render status()}
  </div>

  {#each modes as entry (entry.value)}
    <Tabs.Content
      value={entry.value}
      class="mt-0 flex min-w-0 flex-col rounded-md data-[state=inactive]:hidden"
    >
      {#if entry.value === mode}
        {#if mode === "interactive"}
          <IntegrationBlockNode {attrs} />
        {:else if mode === "static"}
          <DevStaticBlock {attrs} />
        {:else}
          <div
            class="my-3 flex flex-col gap-4 rounded-xl border border-border/70 bg-background p-4"
          >
            <dl class="flex flex-col gap-4">
              <div class="flex flex-col gap-1">
                <dt class="text-xs font-medium text-muted-foreground">
                  {m.apps_playground_summary_label()}
                </dt>
                <dd class="text-pretty text-sm">{preview.summary}</dd>
              </div>
              <div class="flex flex-col gap-1">
                <dt class="text-xs font-medium text-muted-foreground">
                  {m.apps_playground_agent_text_label()}
                </dt>
                <dd>
                  {#if preview.treeText.trim() === ""}
                    <p class="text-[13px] text-muted-foreground">
                      {m.apps_playground_agent_empty()}
                    </p>
                  {:else}
                    <pre
                      class="max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed"
                    >{preview.treeText}</pre>
                  {/if}
                </dd>
              </div>
            </dl>
            {#if preview.audienceSlots.length > 0}
              <p class="text-pretty text-[13px] text-muted-foreground">
                {m.apps_playground_agent_hidden({ count: preview.audienceSlots.length })}
              </p>
            {/if}
          </div>
        {/if}
        <p class="text-pretty text-xs leading-5 text-muted-foreground">{entry.hint}</p>
      {/if}
    </Tabs.Content>
  {/each}
</Tabs.Root>
