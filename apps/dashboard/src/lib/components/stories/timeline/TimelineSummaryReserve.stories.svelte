<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, waitFor } from "storybook/test";
  import TimelineSummaryCue from "./TimelineSummaryCue.svelte";
  import { SUMMARY_HEIGHT_KEY } from "./timelineSummaryReserve";

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  type SummaryCue = "revisit" | "arrive";

  const REVEAL_WAIT_MS = 450;

  const SETTLE_TIMEOUT_MS = 5000;

  const atUrl = (search: string) => ({
    sveltekit_experimental: {
      state: { page: { url: new URL(`https://app.reintersect.com/stories${search}`) } },
    },
  });

  const TIMELINE_URL = atUrl("?view=timeline");

  const found = (canvasElement: HTMLElement, selector: string) =>
    waitFor(
      () => {
        const element = canvasElement.querySelector<HTMLElement>(selector);

        if (!element) throw new Error(`Missing ${selector}`);

        return element;
      },
      { timeout: SETTLE_TIMEOUT_MS },
    );

  const cue = async (canvasElement: HTMLElement, name: SummaryCue) =>
    fireEvent.click(await found(canvasElement, `[data-summary-cue="${name}"]`));

  const visibilityOf = (element: Element) => getComputedStyle(element).visibility;

  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  const keepsTheAxisInPlace = async ({ canvasElement }: PlayContext) => {
    await found(canvasElement, "[data-stories-brief]");
    await waitFor(() => expect(localStorage.getItem(SUMMARY_HEIGHT_KEY)).not.toBeNull());
    await cue(canvasElement, "revisit");
    await waitFor(() => expect(canvasElement.querySelector("[data-stories-brief]")).toBeNull());

    const axis = await found(canvasElement, "[data-timeline-axis]");

    await waitFor(() => expect(visibilityOf(axis)).toBe("visible"), {
      timeout: SETTLE_TIMEOUT_MS,
    });

    const { top } = axis.getBoundingClientRect();

    await cue(canvasElement, "arrive");
    await found(canvasElement, "[data-stories-brief]");
    await expect(axis.getBoundingClientRect().top).toBeCloseTo(top, 0);
  };

  const showsNothingUntilReady = async ({ canvasElement }: PlayContext) => {
    const axis = await found(canvasElement, "[data-timeline-axis]");

    await pause(REVEAL_WAIT_MS);
    await expect(visibilityOf(axis)).toBe("hidden");
    await cue(canvasElement, "arrive");
    await found(canvasElement, "[data-stories-brief]");
    await waitFor(() => expect(visibilityOf(axis)).toBe("visible"));
  };

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Timeline/Summary reserve",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  name="Summary pending, remembered height"
  exportName="PendingRemembered"
  parameters={TIMELINE_URL}
  play={keepsTheAxisInPlace}
>
  <TimelineSummaryCue remembered />
</Story>

<Story
  name="Summary pending, first visit"
  exportName="PendingFirstVisit"
  parameters={TIMELINE_URL}
  play={showsNothingUntilReady}
>
  <TimelineSummaryCue remembered={false} />
</Story>
