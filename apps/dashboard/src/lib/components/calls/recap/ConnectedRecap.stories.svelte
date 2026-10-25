<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import {
    callMirrorFixture,
    MIRROR_ORIGIN_WORKSPACE,
    MIRROR_PEOPLE,
    mirrorStateFixtures,
  } from "$lib/components/calls/block/mirrorFixtures";
  import ConnectedRecapPlayground from "./ConnectedRecapPlayground.svelte";

  const mirrors = mirrorStateFixtures(Date.now());
  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };

  const guessed = callMirrorFixture({
    ...mirrors.ended_summary,
    id: "mirror-guessed-voice",
    people: MIRROR_PEOPLE.map((person) => ({
      ...person,
      present: false,
      probable: person.handle === "m1",
    })),
  });

  const expectGuessed = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const dana = m.connect_calls_person_workspace({
      name: "Dana Okafor",
      workspace: MIRROR_ORIGIN_WORKSPACE,
    });

    await expect(
      await canvas.findAllByText(m.calls_recap_voice_probably({ name: dana })),
    ).not.toHaveLength(0);
  };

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

<Story name="Guessed voice" asChild play={expectGuessed}>
  <ConnectedRecapPlayground mirror={guessed} />
</Story>

<Story name="Guessed voice, light mode" asChild parameters={LIGHT}>
  <ConnectedRecapPlayground mirror={guessed} />
</Story>

<Story name="Guessed voice, phone" asChild globals={PHONE}>
  <ConnectedRecapPlayground mirror={guessed} />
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
