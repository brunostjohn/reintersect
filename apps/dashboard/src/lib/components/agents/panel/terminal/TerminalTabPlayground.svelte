<script lang="ts">
  import type { AgentCodingSandboxState } from "@reintersect/database/zero";
  import type { FakeTerminalOutcome } from "./fakeTerminalTransport";
  import type { TerminalTransport } from "./types.ts";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { createFakeTerminalTransport } from "./fakeTerminalTransport";
  import TerminalTab from "./TerminalTab.svelte";
  import TerminalTabEmptyState from "./TerminalTabEmptyState.svelte";
  import { deriveTerminalView } from "./terminalState";

  interface Props {
    sandbox?: "loading" | "none" | AgentCodingSandboxState;
    outcome?: FakeTerminalOutcome;
    waking?: boolean;
    wakeFailed?: boolean;
  }

  const {
    sandbox = "Running",
    outcome = { kind: "echo" },
    waking = false,
    wakeFailed = false,
  }: Props = $props();

  const CONVERSATION_ID = "conversation-story";

  const queryClient = new QueryClient();
  const transport: TerminalTransport = (options) => createFakeTerminalTransport(outcome)(options);
  const core = { conversationId: CONVERSATION_ID };
  const tab = { id: "tab-story", title: "Terminal 1" };

  const sandboxRow = (state: AgentCodingSandboxState) => ({
    id: "sandbox-story",
    conversationId: CONVERSATION_ID,
    memberId: "member-story",
    state,
    terminalIdleUntil: null,
    wakeFailedAt: wakeFailed ? Date.now() : null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  const sandboxView = () => {
    if (sandbox === "loading") return { current: undefined, details: UNKNOWN };
    if (sandbox === "none") return { current: undefined, details: COMPLETE };

    return { current: sandboxRow(sandbox), details: COMPLETE };
  };

  setIsPhoneContext();
  setStoryZero((queryName) =>
    queryName === "ai.codingSandbox" ? sandboxView() : { current: undefined, details: UNKNOWN },
  );
</script>

<QueryClientProvider client={queryClient}>
  <div class="bg-background text-foreground h-[420px] w-full max-w-3xl border border-border/70">
    {#if waking}
      <TerminalTabEmptyState
        view={deriveTerminalView({
          sandbox: { kind: "row", state: "Stopped", wakeFailedAt: null, leaseCommittedAt: 1 },
          connection: "idle",
          closeReason: null,
          exitCode: null,
          wake: "waking",
          noun: "agent",
        })}
      />
    {:else}
      <TerminalTab active {core} focusSignal={0} {tab} {transport} />
    {/if}
  </div>
</QueryClientProvider>
