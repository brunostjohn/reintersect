<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import { mirrorStateFixtures } from "$lib/components/calls/block/mirrorFixtures";
  import ConnectedCallViewPlayground from "./ConnectedCallViewPlayground.svelte";

  const mirrors = mirrorStateFixtures(Date.now());
  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const expectDetached = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.connect_calls_doorway_detached())).toBeTruthy();
    await expect(canvas.queryByRole("button", { name: m.calls_doorway_join_now() })).toBeNull();
  };

  const expectNoJoin = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(mirrors.live.title ?? "")).toBeTruthy();
    await expect(canvas.queryByRole("button", { name: m.calls_doorway_join_now() })).toBeNull();
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Connected call view",
    component: ConnectedCallViewPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Detached from the host" asChild play={expectDetached}>
  <ConnectedCallViewPlayground mirror={mirrors.live} detached />
</Story>

<Story name="Detached from the host, light" asChild>
  <ConnectedCallViewPlayground mirror={mirrors.live} detached light />
</Story>

<Story name="Detached from the host, phone" asChild globals={PHONE}>
  <ConnectedCallViewPlayground mirror={mirrors.live} detached />
</Story>

<Story name="Read only circle" asChild play={expectNoJoin}>
  <ConnectedCallViewPlayground mirror={mirrors.live} writable={false} />
</Story>

<Story name="Hosted call that ended" asChild>
  <ConnectedCallViewPlayground mirror={mirrors.ended_summary} />
</Story>

<Story name="Nobody in the hosted call yet" asChild>
  <ConnectedCallViewPlayground mirror={mirrors.live_empty} detached />
</Story>
