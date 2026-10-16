<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ActionResult from "./ActionResult.svelte";
  import { STORY_ACTION_DONE, STORY_ACTION_FAILED } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Integration action result",
    component: ActionResult,
  });
</script>

<Story name="Completed with a notice and a link" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <ActionResult output={STORY_ACTION_DONE} appName="Acme Deploys" />
  </div>
</Story>

<Story name="Completed quietly" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <ActionResult output={{ status: "completed", blockId: "block-story" }} />
  </div>
</Story>

<Story name="Completed with field errors" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <ActionResult
      output={{
        status: "completed",
        blockId: "block-story",
        notice: { tone: "warning", text: "Fix the highlighted fields, then try again." },
        fieldErrors: { percent: "Pick 25, 50 or 100.", reason: "Add a short reason." },
      }}
      appName="Acme Deploys"
    />
  </div>
</Story>

<Story name="Failed with offered options" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <ActionResult output={STORY_ACTION_FAILED} appName="Acme Deploys" />
  </div>
</Story>

<Story name="Failed because the app is down" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <ActionResult output={{ status: "failed", blockId: "block-story", reason: "unavailable" }} />
  </div>
</Story>
