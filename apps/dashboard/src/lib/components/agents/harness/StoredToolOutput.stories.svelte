<script module lang="ts">
  import type { StoredItemOutputLoader } from "$lib/components/agents/parts/itemDetail";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { STORED_OUTPUT_PARTS } from "$lib/components/agents/parts/storedOutputFixtures";
  import HarnessStoryFrame from "./HarnessStoryFrame.svelte";
  import StoredOutputStoryHost from "./StoredOutputStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Claude Code and Codex/Stored tool output",
    parameters: { layout: "fullscreen" },
  });

  const FULL_OUTPUT_DELAY_MS = 2500;

  const pending: StoredItemOutputLoader = () => new Promise(() => undefined);

  const resolves =
    (output: unknown): StoredItemOutputLoader =>
    () =>
      Promise.resolve(output);

  const resolvesLater =
    (output: unknown): StoredItemOutputLoader =>
    () =>
      new Promise((resolve) => setTimeout(() => resolve(output), FULL_OUTPUT_DELAY_MS));

  const rejects: StoredItemOutputLoader = () => Promise.reject(new Error("Output not found"));

  const { harnessConnector, harnessMcp, harnessCommand } = STORED_OUTPUT_PARTS;
</script>

<Story name="Connector summary">
  <HarnessStoryFrame
    title="Connector summary"
    note="The synced detail only carries a summary of a connector call. It renders as soon as the row opens: each call's tool, whether it worked, how many items came back, a short preview and the search sources. The full output is still on its way, so the row label shimmers."
  >
    <StoredOutputStoryHost part={harnessConnector} load={pending} opened />
  </HarnessStoryFrame>
</Story>

<Story name="Loading the full output">
  <HarnessStoryFrame
    title="Loading the full output"
    note="Opening the row fetches the full output once. The summary shows while it loads and the full JSON swaps in after a couple of seconds."
  >
    <StoredOutputStoryHost
      part={harnessConnector}
      load={resolvesLater(harnessConnector.output)}
      opened
    />
  </HarnessStoryFrame>
</Story>

<Story name="Full output loaded">
  <HarnessStoryFrame
    title="Full output loaded"
    note="The full output arrived and replaced the summary in the output code block, the same way a small output renders."
  >
    <StoredOutputStoryHost
      part={harnessConnector}
      load={resolves(harnessConnector.output)}
      opened
    />
  </HarnessStoryFrame>
</Story>

<Story name="Full output failed">
  <HarnessStoryFrame
    title="Full output failed"
    note="The full output could not load. The summary stays, and a short line under it says so and offers to try again."
  >
    <StoredOutputStoryHost part={harnessConnector} load={rejects} opened />
  </HarnessStoryFrame>
</Story>

<Story name="Collapsed">
  <HarnessStoryFrame
    title="Collapsed"
    note="Nothing is fetched until the row opens. Open it to watch the summary render and the full output follow."
  >
    <StoredOutputStoryHost part={harnessConnector} load={resolvesLater(harnessConnector.output)} />
  </HarnessStoryFrame>
</Story>

<Story name="Oversized tool output">
  <HarnessStoryFrame
    title="Oversized tool output"
    note="Any other tool output over 256 KB keeps a 2 KB preview in the synced detail. The preview shows in the output block until the full output arrives."
  >
    <StoredOutputStoryHost part={harnessMcp} load={resolvesLater(harnessMcp.output)} opened />
  </HarnessStoryFrame>
</Story>

<Story name="Oversized command output">
  <HarnessStoryFrame
    title="Oversized command output"
    note="A command that printed more than 256 KB opens on the start of its output, then the terminal fills with the rest once it loads."
  >
    <StoredOutputStoryHost
      part={harnessCommand}
      load={resolvesLater(harnessCommand.output)}
      opened
    />
  </HarnessStoryFrame>
</Story>
