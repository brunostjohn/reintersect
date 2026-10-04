<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import { mirrorStateFixtures } from "$lib/components/calls/block/mirrorFixtures";
  import ConnectedRecapPlayground from "./ConnectedRecapPlayground.svelte";

  const mirrors = mirrorStateFixtures(Date.now());
  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };

  const expectHosted = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByText(m.connect_calls_recap_hosted({ workspace: "Rocicorp" })),
    ).toBeTruthy();
    await expect(canvas.queryByRole("button", { name: /transcript/i })).toBeNull();
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Connected recap",
    component: ConnectedRecapPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Ready" asChild play={expectHosted}>
  <ConnectedRecapPlayground mirror={mirrors.ended_summary} />
</Story>

<Story name="Ready, light mode" asChild parameters={LIGHT}>
  <ConnectedRecapPlayground mirror={mirrors.ended_summary} />
</Story>

<Story name="Ready, phone" asChild globals={PHONE}>
  <ConnectedRecapPlayground mirror={mirrors.ended_summary} />
</Story>

<Story name="Still in progress" asChild>
  <ConnectedRecapPlayground mirror={mirrors.live} />
</Story>

<Story name="Writing the summary" asChild>
  <ConnectedRecapPlayground mirror={mirrors.ended_working} />
</Story>

<Story name="Failed at the host" asChild>
  <ConnectedRecapPlayground mirror={mirrors.ended_failed} />
</Story>

<Story name="No audio" asChild>
  <ConnectedRecapPlayground mirror={mirrors.ended_no_transcript} />
</Story>

<Story name="Recap deleted by the host" asChild>
  <ConnectedRecapPlayground mirror={mirrors.ended_recap_deleted} />
</Story>
