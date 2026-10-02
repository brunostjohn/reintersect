<script lang="ts">
  import type { AgentCodingCommandState } from "@reintersect/database/zero";
  import type { FakeCommandTerminalOutcome } from "./fakeCommandTerminalTransport";
  import type { CommandTerminalTransport } from "./types.ts";
  import { cn, setIsPhoneContext } from "@reintersect/ui";
  import { commandTerminalTitle } from "$lib/components/agents/panel/commandTerminal";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import CommandTerminalTab from "./CommandTerminalTab.svelte";
  import {
    createFakeCommandTerminalTransport,
    PYTHON_SESSION_OUTPUT,
  } from "./fakeCommandTerminalTransport";

  interface Props {
    command?: "loading" | "missing" | AgentCodingCommandState;
    commandText?: string;
    exitCode?: number | null;
    canWrite?: boolean;
    phone?: boolean;
    outcome?: FakeCommandTerminalOutcome;
  }

  const {
    command = "Running",
    // i18n-ignore: sample command
    commandText = "python3 -i scripts/inspect_results.py",
    exitCode = null,
    canWrite = true,
    phone = false,
    outcome = { kind: "output", output: PYTHON_SESSION_OUTPUT },
  }: Props = $props();

  const CONVERSATION_ID = "conversation-story";
  const COMMAND_ID = "command-story";

  const transport: CommandTerminalTransport = (options) =>
    createFakeCommandTerminalTransport(outcome)(options);

  const commandRow = (state: AgentCodingCommandState) => ({
    id: COMMAND_ID,
    sandboxId: "sandbox-story",
    repositoryId: null,
    initiatedByMemberId: "member-story",
    personalEnvironmentIncluded: false,
    vercelSessionId: "session-story",
    vercelCommandId: "vercel-command-story",
    command: commandText,
    cwd: "/reintersect/sandbox",
    mode: "Background",
    interactive: true,
    state,
    startedAt: Date.now() - 90_000,
    finishedAt: state === "Running" ? null : Date.now(),
    exitCode,
    outputCursor: 2048,
    outputBytes: 2048,
    outputLines: 12,
    outputEndsWithNewline: false,
    firstDiagnostic: null,
    nextWatchAt: null,
    watchAttempts: 0,
    createdAt: Date.now() - 90_000,
    updatedAt: Date.now(),
  });

  const commandView = () => {
    if (command === "loading") return { current: undefined, details: UNKNOWN };
    if (command === "missing") return { current: undefined, details: COMPLETE };

    return { current: commandRow(command), details: COMPLETE };
  };

  setIsPhoneContext();
  setStoryZero((queryName) =>
    queryName === "ai.codingCommand" ? commandView() : { current: undefined, details: UNKNOWN },
  );
</script>

<div
  class={cn(
    "border border-border/70 bg-background text-foreground",
    phone ? "h-[640px] w-[390px]" : "h-[480px] w-full max-w-3xl",
  )}
>
  <CommandTerminalTab
    active
    core={{ conversationId: CONVERSATION_ID, canWrite }}
    focusSignal={0}
    tab={{ id: "tab-story", title: commandTerminalTitle(commandText), targetId: COMMAND_ID }}
    {transport}
  />
</div>
