import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import ScrollButton from "./ScrollButton.svelte";

afterEach(cleanup);

const dotsOf = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>('[class*="bounce-dots"]'),
];

const chevronOf = (container: HTMLElement) => container.querySelector("svg");

describe("ScrollButton", () => {
  it("swaps the chevron for three bouncing dots while generating", () => {
    const { container } = render(ScrollButton, { awayFromBottom: true, generating: true });

    expect(dotsOf(container)).toHaveLength(3);
    expect(chevronOf(container)).toBeNull();
  });

  it("staggers the dots so they bounce out of phase", () => {
    const { container } = render(ScrollButton, { awayFromBottom: true, generating: true });

    const delays = dotsOf(container).map((dot) => dot.style.animationDelay);

    expect(delays).toEqual(["0ms", "160ms", "320ms"]);
  });

  it("keeps the chevron when no generation is ongoing", () => {
    const { container } = render(ScrollButton, { awayFromBottom: true, generating: false });

    expect(dotsOf(container)).toHaveLength(0);
    expect(chevronOf(container)).not.toBeNull();
  });

  it("leaves the dots unmounted while the button is hidden at the bottom", () => {
    const { container } = render(ScrollButton, { awayFromBottom: false, generating: true });

    expect(dotsOf(container)).toHaveLength(0);
    expect(chevronOf(container)).not.toBeNull();
  });

  it("stays reachable by keyboard while it is away from the bottom", () => {
    const { container } = render(ScrollButton, { awayFromBottom: true });

    const button = container.querySelector("button");

    expect(button?.getAttribute("tabindex")).toBe("0");
    expect(button?.hasAttribute("aria-hidden")).toBe(false);
  });

  it("drops out of the tab order and the accessibility tree when hidden at the bottom", () => {
    const { container } = render(ScrollButton, { awayFromBottom: false });

    const button = container.querySelector("button");

    expect(button?.getAttribute("tabindex")).toBe("-1");
    expect(button?.getAttribute("aria-hidden")).toBe("true");
  });

  it("names the button for assistive technology in both states", () => {
    const { container: idle } = render(ScrollButton, { awayFromBottom: true });

    expect(idle.querySelector("button")?.getAttribute("aria-label")).toBe("Scroll to latest");
    cleanup();

    const { container: busy } = render(ScrollButton, { awayFromBottom: true, generating: true });

    expect(busy.querySelector("button")?.getAttribute("aria-label")).toBe(
      "Scroll to latest, response in progress",
    );
  });
});
