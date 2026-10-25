<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import PromiseCircleRowsPlayground from "./PromiseCircleRowsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Promise chips in circle chat",
    component: PromiseCircleRowsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const chipOn = (canvasElement: HTMLElement, messageId: string, promiseId: string) =>
    canvasElement.querySelector(
      `[data-chat-message="${messageId}"] [data-chat-promise="${promiseId}"]`,
    );

  const showsADatedPromise = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () =>
        expect(chipOn(canvasElement, "kai-pricing", "promise-discount")?.textContent).toContain(
          "Kai, due",
        ),
      SETTLE,
    );
  };

  const chipFollowsTheNewerMessage = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () =>
        expect(chipOn(canvasElement, "theo-redate", "promise-rollback")?.textContent).toContain(
          "You, due tomorrow",
        ),
      SETTLE,
    );
    expect(chipOn(canvasElement, "theo-follow", "promise-rollback")).toBeNull();
    expect(canvasElement.querySelectorAll('[data-chat-promise="promise-rollback"]')).toHaveLength(
      1,
    );
  };

  const marksGuessedVoices = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => {
      const chip = chipOn(canvasElement, "kai-pricing", "promise-discount");

      expect(chip?.getAttribute("data-promise-probable")).toBe("");
      expect(chip?.textContent).toContain("Probably Kai, due");
    }, SETTLE);
    expect(chipOn(canvasElement, "theo-follow", "promise-rollback")?.textContent).toContain(
      "Probably you, due",
    );
  };
</script>

<Story name="Circle chat rows, dark" args={{ theme: "dark" }} play={showsADatedPromise} />

<Story name="Circle chat rows, light" args={{ theme: "light" }} />

<Story name="Circle chat rows, phone" args={{ theme: "dark" }} globals={PHONE} />

<Story
  name="Re-dated by a later message, dark"
  args={{ redated: true, theme: "dark" }}
  play={chipFollowsTheNewerMessage}
/>

<Story name="Re-dated by a later message, light" args={{ redated: true, theme: "light" }} />

<Story
  name="From a guessed voice, dark"
  args={{ probable: true, theme: "dark" }}
  play={marksGuessedVoices}
/>

<Story name="From a guessed voice, light" args={{ probable: true, theme: "light" }} />
