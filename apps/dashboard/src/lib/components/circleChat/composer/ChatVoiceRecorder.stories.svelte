<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { PLAY_WAIT } from "$lib/components/storyPlay";
  import ChatVoiceRecorderPlayground from "./ChatVoiceRecorderPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Composer/Voice memo recorder",
    component: ChatVoiceRecorderPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const askToDiscard = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: /discard voice memo/i }));
    await canvas.findByText(m.voice_memos_discard_confirm(), {}, PLAY_WAIT);
    await expect(canvasElement.querySelectorAll("[data-voice-recorder]").length).toBe(1);
  };

  const sendClosesTheStrip = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: m.voice_memos_send() }));
    await waitFor(
      () => expect(canvasElement.querySelectorAll("[data-voice-recorder]").length).toBe(0),
      PLAY_WAIT,
    );
  };
</script>

<Story
  name="Waiting for the microphone, dark"
  args={{ scenario: "requesting", elapsedMs: 0, theme: "dark" }}
/>

<Story name="Recording, dark" args={{ scenario: "recording", theme: "dark" }} />

<Story name="Recording, light" args={{ scenario: "recording", theme: "light" }} />

<Story name="Paused, dark" args={{ scenario: "paused", elapsedMs: 31_000, theme: "dark" }} />

<Story name="Cap reached, dark" args={{ scenario: "capped", elapsedMs: 900_000, theme: "dark" }} />

<Story
  name="Send closes the strip, dark"
  args={{ scenario: "recording", elapsedMs: 42_000, theme: "dark" }}
  play={sendClosesTheStrip}
/>

<Story
  name="Discard confirm after 10 seconds, dark"
  args={{ scenario: "recording", elapsedMs: 42_000, theme: "dark" }}
  play={askToDiscard}
/>

<Story name="Microphone blocked, dark" args={{ scenario: "denied", elapsedMs: 0, theme: "dark" }} />

<Story name="No microphone, dark" args={{ scenario: "missing", elapsedMs: 0, theme: "dark" }} />

<Story
  name="Microphone failed to start, light"
  args={{ scenario: "failed", elapsedMs: 0, theme: "light" }}
/>

<Story name="Recording, phone" args={{ scenario: "recording", theme: "dark" }} globals={PHONE} />

<Story
  name="Cap reached, phone"
  args={{ scenario: "capped", elapsedMs: 900_000, theme: "dark" }}
  globals={PHONE}
/>
