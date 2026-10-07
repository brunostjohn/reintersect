<script module lang="ts">
  import type { StoredItemOutputLoader } from "./itemDetail";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HarnessStoryFrame from "$lib/components/agents/harness/HarnessStoryFrame.svelte";
  import MultiExecuteStoryHost from "./MultiExecuteStoryHost.svelte";
  import { STORED_OUTPUT_PARTS } from "./storedOutputFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Connector calls",
    parameters: { layout: "fullscreen" },
  });

  const FULL_OUTPUT_DELAY_MS = 2500;

  const APPS_ROW = ["connectedApps"];

  const SEARCH_ROW = ["search-0"];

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

  const { nativeConnector, emptyConnector } = STORED_OUTPUT_PARTS;
</script>

<Story name="Collapsed">
  <HarnessStoryFrame
    title="Collapsed"
    note="The rows the chain always drew: a search with its sources, then one row for the connected apps. Nothing loads until a row opens."
  >
    <MultiExecuteStoryHost part={nativeConnector} load={resolvesLater(nativeConnector.output)} />
  </HarnessStoryFrame>
</Story>

<Story name="Loading the full output">
  <HarnessStoryFrame
    title="Loading the full output"
    note="The connected apps row opens on a summary of its own calls: the tool, whether it worked, how many items came back and a short preview. The label shimmers while the full output loads."
  >
    <MultiExecuteStoryHost part={nativeConnector} load={pending} opened={APPS_ROW} />
  </HarnessStoryFrame>
</Story>

<Story name="Full output loaded">
  <HarnessStoryFrame
    title="Full output loaded"
    note="The full output arrived and replaced the summary with those calls' results as JSON."
  >
    <MultiExecuteStoryHost
      part={nativeConnector}
      load={resolves(nativeConnector.output)}
      opened={APPS_ROW}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Full output failed">
  <HarnessStoryFrame
    title="Full output failed"
    note="The full output could not load. The summary stays, and a short line under it says so and offers to try again."
  >
    <MultiExecuteStoryHost part={nativeConnector} load={rejects} opened={APPS_ROW} />
  </HarnessStoryFrame>
</Story>

<Story name="No results">
  <HarnessStoryFrame
    title="No results"
    note="A call that came back empty still opens on its summary: it worked, 0 items, and the short preview of what it returned."
  >
    <MultiExecuteStoryHost part={emptyConnector} load={pending} opened={APPS_ROW} />
  </HarnessStoryFrame>
</Story>

<Story name="Web search row opened">
  <HarnessStoryFrame
    title="Web search row opened"
    note="A search row opens on its own call. Its sources stay under the row, so the summary shows the preview instead, and the full result follows."
  >
    <MultiExecuteStoryHost
      part={nativeConnector}
      load={resolvesLater(nativeConnector.output)}
      opened={SEARCH_ROW}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Detail unavailable">
  <HarnessStoryFrame
    title="Detail unavailable"
    note="The synced detail itself could not load. The row stays shut and a line under it offers to try again."
  >
    <MultiExecuteStoryHost part={nativeConnector} load={pending} detail="error" opened={APPS_ROW} />
  </HarnessStoryFrame>
</Story>

<Story name="Live call">
  <HarnessStoryFrame
    title="Live call"
    note="A call from the turn that is still streaming already holds its full output, so the row opens straight onto it without a fetch."
  >
    <MultiExecuteStoryHost
      part={nativeConnector}
      load={pending}
      detail="inline"
      opened={APPS_ROW}
    />
  </HarnessStoryFrame>
</Story>
