<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HarnessChainStory from "./HarnessChainStory.svelte";
  import HarnessStoryFrame from "./HarnessStoryFrame.svelte";
  import { DETAIL_PARTS } from "./harnessStepStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Claude Code and Codex/Detail step",
    parameters: { layout: "fullscreen" },
  });

  const WEB_PAGE_OPENED = [DETAIL_PARTS.webPageSettled.toolCallId];
</script>

<Story name="Web page, reading">
  <HarnessStoryFrame
    title="Web page, reading"
    note="Claude Code's WebFetch while it runs. It reads like our own page read, with the address as the subject."
  >
    <HarnessChainStory parts={[DETAIL_PARTS.webPageRunning]} active />
  </HarnessStoryFrame>
</Story>

<Story name="Web page, read">
  <HarnessStoryFrame
    title="Web page, read"
    note="Open the row for the prompt Claude gave the fetch and the summary it came back with."
  >
    <HarnessChainStory parts={[DETAIL_PARTS.webPageSettled]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Web page, summary loading">
  <HarnessStoryFrame
    title="Web page, summary loading"
    note="Opened on a finished turn before the summary arrived. The row stays shut and marked busy until it does."
  >
    <HarnessChainStory
      parts={[DETAIL_PARTS.webPageSettled]}
      active={false}
      detail="loading"
      opened={WEB_PAGE_OPENED}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Web page, summary unavailable">
  <HarnessStoryFrame
    title="Web page, summary unavailable"
    note="The summary could not load. A line under the row says so and offers to try again."
  >
    <HarnessChainStory
      parts={[DETAIL_PARTS.webPageSettled]}
      active={false}
      detail="error"
      opened={WEB_PAGE_OPENED}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Web page, failed">
  <HarnessStoryFrame
    title="Web page, failed"
    note="The fetch failed. The row says so and opens onto the prompt and the error."
  >
    <HarnessChainStory parts={[DETAIL_PARTS.webPageFailed]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Web page, stopped">
  <HarnessStoryFrame
    title="Web page, stopped"
    note="The turn ended while the fetch was still out. The row says it stopped instead of reading forever."
  >
    <HarnessChainStory parts={[DETAIL_PARTS.webPageStopped]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Web page, no address">
  <HarnessStoryFrame
    title="Web page, no address"
    note="A fetch whose address never arrived. The row still reads as a page read and has nothing to open."
  >
    <HarnessChainStory parts={[DETAIL_PARTS.webPageEmpty]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Plan, writing">
  <HarnessStoryFrame
    title="Plan, writing"
    note="ExitPlanMode before its plan has streamed in. Nothing to open yet."
  >
    <HarnessChainStory parts={[DETAIL_PARTS.planRunning]} active />
  </HarnessStoryFrame>
</Story>

<Story name="Plan, proposed">
  <HarnessStoryFrame title="Plan, proposed" note="Open the row to read the plan Claude proposed.">
    <HarnessChainStory parts={[DETAIL_PARTS.planSettled]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Skill">
  <HarnessStoryFrame title="Skill" note="A skill Claude loaded, named as the subject.">
    <HarnessChainStory parts={[DETAIL_PARTS.skillSettled]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Skill, failed">
  <HarnessStoryFrame title="Skill, failed" note="An unknown skill. The row opens onto the error.">
    <HarnessChainStory parts={[DETAIL_PARTS.skillFailed]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Monitor">
  <HarnessStoryFrame
    title="Monitor"
    note="A monitor on a log, with the command as the subject and what it watches for as detail."
  >
    <HarnessChainStory parts={[DETAIL_PARTS.monitorSettled]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="In a chain">
  <HarnessStoryFrame title="In a chain" note="Every detail step stacked on the rail.">
    <HarnessChainStory
      parts={[
        DETAIL_PARTS.webPageSettled,
        DETAIL_PARTS.skillSettled,
        DETAIL_PARTS.planSettled,
        DETAIL_PARTS.monitorSettled,
        DETAIL_PARTS.webPageStopped,
      ]}
      active={false}
    />
  </HarnessStoryFrame>
</Story>
