import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createState } from "$lib/components/homepage/chapter-state";
import ProductAgentCard from "./ProductAgentCard.svelte";

vi.mock("@reintersect/ui", async () => {
  const { default: Avatar } = await import("./test-avatar.svelte");

  return { BlobatarAvatar: Avatar };
});

vi.mock("@reintersect/ui/utils", () => ({
  cn: (...classes: Array<string | false | undefined>) =>
    classes.filter((className): className is string => Boolean(className)).join(" "),
}));

afterEach(cleanup);

describe("agent run card", () => {
  it("keeps the card in place while status words cascade", () => {
    const view = render(ProductAgentCard, {
      props: {
        state: createState(3000, {
          agentPhase: "reading",
          statusProgress: 0.5,
          agentElapsedMs: 1200,
        }),
        onAction: () => {},
      },
    });
    const words = [...view.container.querySelectorAll(".demo-run-word")];
    const opacities = new Set(words.map((word) => word.getAttribute("style")));

    expect(view.container.querySelector(".demo-run-card")?.getAttribute("style")).toBeNull();
    expect(words.length).toBeGreaterThan(1);
    expect(opacities.size).toBeGreaterThan(1);
  });

  it("leads the incoming status line with its earliest words", () => {
    const view = render(ProductAgentCard, {
      props: {
        state: createState(3000, {
          agentPhase: "complete",
          statusProgress: 0.5,
          agentElapsedMs: 1200,
        }),
        onAction: () => {},
      },
    });
    const lines = [...view.container.querySelectorAll(".demo-run-word-line")];
    const words = [...(lines.at(-1)?.querySelectorAll<HTMLElement>(".demo-run-word") ?? [])];

    expect(words.length).toBeGreaterThan(5);
    expect(Number(words[0].style.opacity)).toBeGreaterThan(Number(words[5].style.opacity));
  });
});
