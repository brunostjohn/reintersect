<script lang="ts">
  import type { ClientToolName } from "@reintersect/background-jobs/ai/clientTools";
  import type { Component } from "svelte";
  import type { ClientToolProps } from "$lib/components/agents/parts/types";
  import type { ClientToolsState } from "$lib/components/agents/useClientTools.svelte";
  import { CreateConnectionTool } from "./createConnection";
  import { MultiChoiceTool } from "./multiChoice";

  const controllers: { [K in ClientToolName]: Component<ClientToolProps<K>> } = {
    createConnection: CreateConnectionTool,
    multiChoice: MultiChoiceTool,
  };

  interface Props {
    clientTools: ClientToolsState;
    chatId?: string;
  }

  const { clientTools, chatId }: Props = $props();

  type AnyClientToolProps = ClientToolProps<ClientToolName>;

  const active = $derived.by(() => {
    if (clientTools.pending === undefined) return undefined;

    const { toolName, input, submit, skip, messageId, toolCallId } = clientTools.pending;

    return {
      Controller: controllers[toolName] as Component<AnyClientToolProps>,
      props: { input, submit, skip, messageId, toolCallId } as Pick<
        AnyClientToolProps,
        "input" | "submit" | "skip" | "messageId" | "toolCallId"
      >,
    };
  });
</script>

{#if active !== undefined && chatId !== undefined}
  <div
    class="border-card-foreground/15 bg-primary-foreground text-primary relative z-10 w-full rounded-3xl border p-2 shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
  >
    <active.Controller {...active.props} {chatId} />
  </div>
{/if}
