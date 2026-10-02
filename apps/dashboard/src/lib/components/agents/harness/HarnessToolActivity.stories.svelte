<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HarnessChainStory from "./HarnessChainStory.svelte";
  import HarnessStoryFrame from "./HarnessStoryFrame.svelte";
  import { TOOL_PARTS } from "./harnessStepStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Claude Code and Codex/Tool step",
    parameters: { layout: "fullscreen" },
  });

  const MCP_OPENED = [TOOL_PARTS.mcp.toolCallId];
</script>

<Story name="Running">
  <HarnessStoryFrame
    title="Running"
    note="A tool we have no dedicated row for, still working. The row shimmers and opens onto the input it was given."
  >
    <HarnessChainStory parts={[TOOL_PARTS.running]} active />
  </HarnessStoryFrame>
</Story>

<Story name="Settled with detail">
  <HarnessStoryFrame
    title="Settled with detail"
    note="Open the row to read the input and the output in the code block."
  >
    <HarnessChainStory parts={[TOOL_PARTS.settled]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Detail loading">
  <HarnessStoryFrame
    title="Detail loading"
    note="Opened on a finished turn before the input and output arrived. The row stays shut and marked busy until they do."
  >
    <HarnessChainStory
      parts={[TOOL_PARTS.mcp]}
      active={false}
      detail="loading"
      opened={MCP_OPENED}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Detail unavailable">
  <HarnessStoryFrame
    title="Detail unavailable"
    note="The input and output could not load. A line under the row says so and offers to try again."
  >
    <HarnessChainStory parts={[TOOL_PARTS.mcp]} active={false} detail="error" opened={MCP_OPENED} />
  </HarnessStoryFrame>
</Story>

<Story name="Error">
  <HarnessStoryFrame
    title="Error"
    note="The call failed. The row says so with the alert icon and opens onto the error text."
  >
    <HarnessChainStory parts={[TOOL_PARTS.failed]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="MCP tool from a server">
  <HarnessStoryFrame
    title="MCP tool from a server"
    note="An MCP tool names its server. The output runs past twenty lines, so the code block clamps it behind the fade."
  >
    <HarnessChainStory parts={[TOOL_PARTS.mcp]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Empty">
  <HarnessStoryFrame
    title="Empty"
    note="A settled tool with no input or output worth showing: a plain row that does not open."
  >
    <HarnessChainStory parts={[TOOL_PARTS.empty]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="In a chain">
  <HarnessStoryFrame
    title="In a chain"
    note="Every tool state stacked on the rail the way a transcript renders them."
  >
    <HarnessChainStory
      parts={[TOOL_PARTS.settled, TOOL_PARTS.mcp, TOOL_PARTS.failed, TOOL_PARTS.running]}
      active
    />
  </HarnessStoryFrame>
</Story>
