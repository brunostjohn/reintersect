<script lang="ts">
  import type { ClientToolName, ClientTools } from "@reintersect/background-jobs/ai/clientTools";
  import type { Component } from "svelte";
  import type { ClientToolProps } from "$lib/components/agents/parts/types";
  import type { ClientToolsState } from "$lib/components/agents/useClientTools.svelte";
  import { mutators } from "@reintersect/zero";
  import { useZero } from "@reintersect/zero-svelte";
  import { CreateConnectionTool } from "./createConnection";
  import { MultiChoiceTool } from "./multiChoice";

  const controllers: { [K in ClientToolName]: Component<ClientToolProps<K>> } = {
    createConnection: CreateConnectionTool,
    multiChoice: MultiChoiceTool,
  };

  interface Props {
    clientTools: ClientToolsState;
    chatId?: string;
    startedByMe?: boolean;
  }

  const { clientTools, chatId, startedByMe = true }: Props = $props();

  const z = useZero();

  type AnyClientToolProps = ClientToolProps<ClientToolName>;

  interface ActiveClientTool {
    Controller: Component<AnyClientToolProps>;
    props: Pick<
      AnyClientToolProps,
      "input" | "submit" | "skip" | "messageId" | "toolCallId" | "startedByMe"
    >;
  }

  let active = $state.raw<ActiveClientTool | undefined>(undefined);

  $effect(() => {
    const { pending } = clientTools;

    if (pending === undefined) return;

    const { toolName, input, submit, skip, messageId, toolCallId } = pending;
    const conversationId = chatId;

    active = {
      Controller: controllers[toolName] as Component<AnyClientToolProps>,
      props: {
        input,
        submit,
        skip: async (output: ClientTools[ClientToolName]["output"]) => {
          await skip(output as never);

          if (conversationId === undefined) return;

          z.mutate(
            mutators.ai.rejectClientTool({ conversationId, messageId, toolCallId, toolName }),
          );
        },
        messageId,
        toolCallId,
        startedByMe,
      } as ActiveClientTool["props"],
    };
  });
</script>

{#if clientTools.promptBlocked && active !== undefined && chatId !== undefined}
  <div
    class="border-card-foreground/15 bg-primary-foreground text-primary relative z-10 w-full rounded-3xl border p-2 shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
  >
    <active.Controller {...active.props} {chatId} />
  </div>
{/if}
