<script lang="ts">
  import type { AgentCodingCommandState } from "@reintersect/database/zero";
  import type { CommandTerminalTransport } from "./types.ts";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import CommandTerminalTab from "./CommandTerminalTab.svelte";

  interface Props {
    state?: AgentCodingCommandState | "missing";
    exitCode?: number | null;
    canWrite: boolean;
    transport: CommandTerminalTransport;
    claimFocus?: () => boolean;
  }

  const {
    state = "Running",
    exitCode = null,
    canWrite,
    transport,
    claimFocus = () => false,
  }: Props = $props();

  const commandView = () =>
    state === "missing"
      ? { current: undefined, details: COMPLETE }
      : {
          current: {
            id: "command-test",
            command: "python3",
            interactive: true,
            state,
            exitCode,
            outputCursor: 64,
          },
          details: COMPLETE,
        };

  setIsPhoneContext();
  setStoryZero((queryName) =>
    queryName === "ai.codingCommand" ? commandView() : { current: undefined, details: UNKNOWN },
  );
</script>

<CommandTerminalTab
  active
  core={{ conversationId: "conversation-test", canWrite }}
  focusSignal={0}
  {claimFocus}
  tab={{ id: "tab-test", title: "python3", targetId: "command-test" }}
  {transport}
/>
