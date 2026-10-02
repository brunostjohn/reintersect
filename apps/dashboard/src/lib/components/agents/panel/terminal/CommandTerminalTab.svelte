<script lang="ts">
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { CommandTerminalTabRow, CommandTerminalTransport } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { useIsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { mode } from "mode-watcher";
  import { onDestroy, untrack } from "svelte";
  import { usePanelTabFocus } from "$lib/components/agents/panel/panelTabFocus.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { liveCommandTerminalTransport } from "./commandTerminalConnection";
  import { CommandTerminalSession } from "./commandTerminalSession.svelte";
  import { commandTerminalStatus } from "./commandTerminalStatus";
  import TerminalKeyBar from "./TerminalKeyBar.svelte";
  import TerminalStatusLine from "./TerminalStatusLine.svelte";
  import TerminalTabEmptyState from "./TerminalTabEmptyState.svelte";
  import TerminalViewport from "./TerminalViewport.svelte";

  interface Props {
    core: Pick<ConversationCore, "conversationId" | "canWrite">;
    tab: CommandTerminalTabRow;
    active: boolean;
    focusSignal: number;
    claimFocus?: () => boolean;
    transport?: CommandTerminalTransport;
  }

  const {
    core,
    tab,
    active,
    focusSignal,
    claimFocus = () => false,
    transport = liveCommandTerminalTransport,
  }: Props = $props();

  const isPhone = useIsPhone();
  const conversationId = $derived(tab.conversationId ?? core.conversationId);
  const commandQuery = useZeroQuery(() =>
    conversationId === undefined || tab.targetId === null
      ? undefined
      : queries.ai.codingCommand({ conversationId, commandId: tab.targetId }),
  );
  const command = $derived(commandQuery.current);
  const session = untrack(
    () =>
      new CommandTerminalSession({
        target: () =>
          conversationId === undefined || tab.targetId === null
            ? undefined
            : { conversationId, commandId: tab.targetId },
        command: () => command,
        canWrite: () => core.canWrite,
        transport,
      }),
  );

  const missing = $derived(
    tab.targetId === null ||
      session.missing ||
      (commandQuery.complete && commandQuery.current === undefined),
  );
  const status = $derived(
    command === undefined
      ? undefined
      : commandTerminalStatus({
          command,
          canWrite: core.canWrite,
          outputFailed: session.outputFailed,
        }),
  );
  const missingView = {
    title: m.agents_command_terminal_missing_title(),
    body: m.agents_command_terminal_missing_body(),
  };

  $effect(() => session.setActive(active));

  usePanelTabFocus({
    active: () => active,
    focusSignal: () => focusSignal,
    claimFocus: () => claimFocus(),
    focus: () => session.focus(),
  });

  $effect(() => {
    void mode.current;

    const frame = requestAnimationFrame(() => session.applyTheme());

    return () => cancelAnimationFrame(frame);
  });

  onDestroy(() => session.dispose());
</script>

{#if missing}
  <TerminalTabEmptyState view={missingView} />
{:else if command !== undefined}
  <div class="flex h-full flex-col">
    <TerminalViewport
      attachment={session.attachment}
      fixed
      label={m.agents_terminal_tab_label({ title: tab.title })}
    />

    {#if status}
      <TerminalStatusLine
        action={status.action}
        message={status.message}
        onAction={() => session.retry()}
      />
    {/if}

    {#if isPhone.current && session.acceptsInput}
      <TerminalKeyBar terminal={session} />
    {/if}
  </div>
{/if}
