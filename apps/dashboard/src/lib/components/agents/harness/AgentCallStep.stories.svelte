<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { AGENT_CALL_TASKS, CLAUDE_MESSAGES, CODEX_CALLS } from "./agentCallStoryFixtures";
  import HarnessChainStory from "./HarnessChainStory.svelte";
  import HarnessStoryFrame from "./HarnessStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Claude Code and Codex/Subagent messages",
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const OPEN_IN_PANEL = { openSubagent: () => undefined };

  const opened = (part: { toolCallId: string }) => [part.toolCallId];
</script>

<Story name="Messaged">
  <HarnessStoryFrame
    title="Messaged"
    note="Claude Code sent a running subagent a follow-up. The row names the subagent from its task row."
  >
    <HarnessChainStory
      parts={[CLAUDE_MESSAGES.sent]}
      active={false}
      tasks={AGENT_CALL_TASKS.claude}
      navigation={OPEN_IN_PANEL}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Messaged, opened">
  <HarnessStoryFrame
    title="Messaged, opened"
    note="Opening the row shows what the main agent said and offers Open for the subagent's conversation."
  >
    <HarnessChainStory
      parts={[CLAUDE_MESSAGES.sent]}
      active={false}
      tasks={AGENT_CALL_TASKS.claude}
      navigation={OPEN_IN_PANEL}
      opened={opened(CLAUDE_MESSAGES.sent)}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Messaging">
  <HarnessStoryFrame title="Messaging" note="The call is still going out on a live turn.">
    <HarnessChainStory
      parts={[CLAUDE_MESSAGES.sending]}
      active
      tasks={AGENT_CALL_TASKS.claude}
      navigation={OPEN_IN_PANEL}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Not delivered">
  <HarnessStoryFrame
    title="Not delivered"
    note="Claude Code answered with success false. The row says the message did not get through and shows the reason it gave."
  >
    <HarnessChainStory
      parts={[CLAUDE_MESSAGES.undelivered]}
      active={false}
      tasks={AGENT_CALL_TASKS.claudeStopped}
      navigation={OPEN_IN_PANEL}
      opened={opened(CLAUDE_MESSAGES.undelivered)}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Resumed a stopped subagent">
  <HarnessStoryFrame
    title="Resumed a stopped subagent"
    note="The subagent had finished, so Claude Code started it again with the message. It still reads as a message to that subagent."
  >
    <HarnessChainStory
      parts={[CLAUDE_MESSAGES.resumed]}
      active={false}
      tasks={AGENT_CALL_TASKS.claude}
      navigation={OPEN_IN_PANEL}
      opened={opened(CLAUDE_MESSAGES.resumed)}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Long message loading">
  <HarnessStoryFrame
    title="Long message loading"
    note="The preview cut the message short, so opening the row loads the whole message. It stays shut and marked busy until it arrives."
  >
    <HarnessChainStory
      parts={[CLAUDE_MESSAGES.long]}
      active={false}
      tasks={AGENT_CALL_TASKS.claude}
      navigation={OPEN_IN_PANEL}
      detail="loading"
      opened={opened(CLAUDE_MESSAGES.long)}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Long message unavailable">
  <HarnessStoryFrame
    title="Long message unavailable"
    note="The whole message could not load. A line under the row says so and offers to try again."
  >
    <HarnessChainStory
      parts={[CLAUDE_MESSAGES.long]}
      active={false}
      tasks={AGENT_CALL_TASKS.claude}
      navigation={OPEN_IN_PANEL}
      detail="error"
      opened={opened(CLAUDE_MESSAGES.long)}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Task rows loading">
  <HarnessStoryFrame
    title="Task rows loading"
    note="Until the rows arrive the row cannot name the subagent, so it says a subagent and offers no Open."
  >
    <HarnessChainStory
      parts={[CLAUDE_MESSAGES.sent]}
      active={false}
      tasks="loading"
      navigation={OPEN_IN_PANEL}
      opened={opened(CLAUDE_MESSAGES.sent)}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Task rows unavailable">
  <HarnessStoryFrame
    title="Task rows unavailable"
    note="The task query failed. The row reads exactly as it would without a row."
  >
    <HarnessChainStory
      parts={[CLAUDE_MESSAGES.sent]}
      active={false}
      tasks="error"
      navigation={OPEN_IN_PANEL}
    />
  </HarnessStoryFrame>
</Story>

<Story name="No matching subagent">
  <HarnessStoryFrame
    title="No matching subagent"
    note="No task row carries this agent id, for example one older than the 50 newest tasks. The raw id never shows."
  >
    <HarnessChainStory
      parts={[CLAUDE_MESSAGES.sent]}
      active={false}
      tasks={[]}
      navigation={OPEN_IN_PANEL}
      opened={opened(CLAUDE_MESSAGES.sent)}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Without the side panel">
  <HarnessStoryFrame
    title="Without the side panel"
    note="Where the panel cannot open a subagent, Open is not there at all."
  >
    <HarnessChainStory
      parts={[CLAUDE_MESSAGES.sent]}
      active={false}
      tasks={AGENT_CALL_TASKS.claude}
      opened={opened(CLAUDE_MESSAGES.sent)}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Codex, spawn and follow-ups">
  <HarnessStoryFrame
    title="Codex, spawn and follow-ups"
    note="Codex's spawn gets the same subagent row as Claude Code's, then its message, wait and close each get their own row."
  >
    <HarnessChainStory
      parts={[CODEX_CALLS.spawn, CODEX_CALLS.sendInput, CODEX_CALLS.waitedOne, CODEX_CALLS.close]}
      active={false}
      tasks={AGENT_CALL_TASKS.codexFinished}
      navigation={OPEN_IN_PANEL}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Codex, messaged">
  <HarnessStoryFrame
    title="Codex, messaged"
    note="Codex sent input to a running subagent. Opening the row shows the message and Open."
  >
    <HarnessChainStory
      parts={[CODEX_CALLS.sendInput]}
      active={false}
      tasks={AGENT_CALL_TASKS.codex}
      navigation={OPEN_IN_PANEL}
      opened={opened(CODEX_CALLS.sendInput)}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Codex, waiting for one">
  <HarnessStoryFrame
    title="Codex, waiting for one"
    note="Codex is blocked until its subagent reports back. Before this row existed the chain showed nothing here."
  >
    <HarnessChainStory
      parts={[CODEX_CALLS.waitingOne]}
      active
      tasks={AGENT_CALL_TASKS.codex}
      navigation={OPEN_IN_PANEL}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Codex, waited for one">
  <HarnessStoryFrame
    title="Codex, waited for one"
    note="The subagent finished. Opening the row shows the start of its reply and Open for the whole conversation."
  >
    <HarnessChainStory
      parts={[CODEX_CALLS.waitedOne]}
      active={false}
      tasks={AGENT_CALL_TASKS.codexFinished}
      navigation={OPEN_IN_PANEL}
      opened={opened(CODEX_CALLS.waitedOne)}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Codex, waiting for three">
  <HarnessStoryFrame
    title="Codex, waiting for three"
    note="One wait on several subagents counts them instead of naming one."
  >
    <HarnessChainStory
      parts={[CODEX_CALLS.waitingThree]}
      active
      tasks={AGENT_CALL_TASKS.codex}
      navigation={OPEN_IN_PANEL}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Codex, waited for three">
  <HarnessStoryFrame
    title="Codex, waited for three"
    note="Opening the row lists each subagent with its state, the start of its reply and its own Open."
  >
    <HarnessChainStory
      parts={[CODEX_CALLS.waitedThree]}
      active={false}
      tasks={AGENT_CALL_TASKS.codexFinished}
      navigation={OPEN_IN_PANEL}
      opened={opened(CODEX_CALLS.waitedThree)}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Codex, timed out">
  <HarnessStoryFrame
    title="Codex, timed out"
    note="The wait ended before either subagent finished. Both are still running."
  >
    <HarnessChainStory
      parts={[CODEX_CALLS.timedOut]}
      active={false}
      tasks={AGENT_CALL_TASKS.codex}
      navigation={OPEN_IN_PANEL}
      opened={opened(CODEX_CALLS.timedOut)}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Codex, closed and resumed">
  <HarnessStoryFrame
    title="Codex, closed and resumed"
    note="Closing a subagent and starting it again each get a row that names it."
  >
    <HarnessChainStory
      parts={[CODEX_CALLS.close, CODEX_CALLS.resume]}
      active={false}
      tasks={AGENT_CALL_TASKS.codex}
      navigation={OPEN_IN_PANEL}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Codex, waited for three on a phone" globals={PHONE}>
  <HarnessStoryFrame
    title="Waited for three on a phone"
    note="Names truncate before the state does, and each Open stays reachable."
  >
    <HarnessChainStory
      parts={[CODEX_CALLS.waitedThree]}
      active={false}
      tasks={AGENT_CALL_TASKS.codexFinished}
      navigation={OPEN_IN_PANEL}
      opened={opened(CODEX_CALLS.waitedThree)}
    />
  </HarnessStoryFrame>
</Story>
