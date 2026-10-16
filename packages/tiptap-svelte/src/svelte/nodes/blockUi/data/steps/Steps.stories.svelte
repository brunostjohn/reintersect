<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Steps",
    component: BlockUiDataStoryHarness,
  });

  const step = (state: string, label: string, description?: string) =>
    node("uiStep", description === undefined ? { state, label } : { state, label, description });

  const PIPELINE = [
    node("uiSteps", {}, [
      step("success", "Build image", "Finished in 1m 12s"),
      step("success", "Run migrations"),
      step("running", "Deploy to 12 regions", "3 of 12 regions live"),
      step("queued", "Smoke tests"),
      step("neutral", "Announce release"),
    ]),
  ];

  const EVERY_STATE = [
    node("uiSteps", {}, [
      step("done", "Plan approved"),
      step("skipped", "Design review", "Not needed for a copy change"),
      step("warning", "Security scan", "2 medium findings to triage"),
      step("failure", "Load test", "p95 above 400 ms"),
      step("blocked", "Launch", "Waiting on the load test"),
      step("cancelled", "Beta invite"),
    ]),
  ];

  const LONG = [
    node("uiSteps", {}, [
      step(
        "running",
        "A step label long enough to wrap onto a second line inside a narrow block",
        "And a description that explains exactly what the step is waiting for, who owns it, and when it is expected to finish.",
      ),
      step("queued", "Next"),
    ]),
  ];

  interface ShardOptions {
    readonly state: string;
    readonly from: number;
    readonly count: number;
  }

  const shards = ({ state, from, count }: ShardOptions) =>
    Array.makeBy(count, (index) => step(state, `Migrate shard ${from + index}`));

  const MANY = [
    node("uiSteps", {}, [
      ...shards({ state: "success", from: 1, count: 12 }),
      ...shards({ state: "running", from: 13, count: 12 }),
      ...shards({ state: "queued", from: 25, count: 24 }),
    ]),
  ];

  const showAll = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Show all 48 items" }));
    await waitFor(() => expect(canvas.getByText("Migrate shard 48")).toBeVisible());
  };
</script>

<Story name="Pipeline" args={{ content: PIPELINE }} />
<Story name="Every state" args={{ content: EVERY_STATE }} />
<Story name="Long text" args={{ content: LONG, width: "narrow" }} />
<Story name="Many steps" args={{ content: MANY }} />
<Story name="Many steps, all shown" args={{ content: MANY }} play={showAll} />
<Story name="Dark" args={{ content: [...PIPELINE, ...EVERY_STATE], theme: "dark" }} />
