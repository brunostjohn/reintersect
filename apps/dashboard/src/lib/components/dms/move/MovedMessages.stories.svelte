<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor } from "storybook/test";
  import MovedStreamPlayground from "./MovedStreamPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Move/Moved messages in the chat",
    component: MovedStreamPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const spansItsOriginalDays = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelector('[data-chat-message="moved-ask"]')).not.toBeNull(),
      SETTLE,
    );
    expect(canvasElement.querySelectorAll("[data-chat-day]")).toHaveLength(4);
  };

  const saysBothTimes = async ({ canvasElement }: PlayContext) => {
    const time = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        '[data-chat-message="moved-ask"] [data-chat-moved-time]',
      );
      if (found === null) throw new Error("The moved row is not live yet");

      return found;
    }, SETTLE);

    await userEvent.hover(time);
    await waitFor(
      () =>
        expect(document.querySelector("[data-chat-moved-tooltip]")?.textContent).toContain(
          "Moved here on",
        ),
      SETTLE,
    );
  };
</script>

<Story name="Two days in one block, dark" args={{ theme: "dark" }} play={spansItsOriginalDays} />

<Story name="Two days in one block, light" args={{ theme: "light" }} />

<Story
  name="The time says when it was said and moved"
  args={{ theme: "dark" }}
  play={saysBothTimes}
/>

<Story name="Phone" args={{ theme: "dark" }} globals={PHONE} />
