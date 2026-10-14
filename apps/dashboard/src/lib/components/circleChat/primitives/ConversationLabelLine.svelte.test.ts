import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import ConversationLabelLine from "./ConversationLabelLine.test.svelte";
import { LABELS } from "./primitiveStoryFixtures";

const titleLink = (container: HTMLElement) => {
  const link = container.querySelector<HTMLAnchorElement>("a[href]");
  if (link === null) throw new Error("The label did not render its title link");

  return link;
};

describe("ConversationLabelLine", () => {
  afterEach(() => cleanup());

  it("keeps SvelteKit from preloading the conversation page when the click stays in place", () => {
    const { container } = render(ConversationLabelLine, {
      label: LABELS.agreed,
      onopen: () => undefined,
    });

    expect(titleLink(container).getAttribute("data-sveltekit-preload-data")).toBe("off");
  });

  it("leaves a label that navigates to SvelteKit's hover preload", () => {
    const { container } = render(ConversationLabelLine, { label: LABELS.agreed });

    expect(titleLink(container).hasAttribute("data-sveltekit-preload-data")).toBe(false);
  });
});
