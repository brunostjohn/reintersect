import { cleanup, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Harness from "$lib/components/agents/mdx/AgentMdxHarness.test.svelte";

const fixtures = vi.hoisted(() => {
  const circleRow = {
    current: { id: "01JCIRCLE", name: "Design", emoji: "🎨", slug: "design", visibility: "public" },
    error: undefined,
    notFound: false,
  };

  return {
    circleRow,
    emptyRow: { current: undefined, error: undefined, notFound: true },
    buildQuery: () => ({ table: "team" }),
  };
});

vi.mock("@reintersect/zero", () => ({
  queries: {
    circles: { byId: fixtures.buildQuery, findBySlug: fixtures.buildQuery },
    people: { person: fixtures.buildQuery },
    posts: { thisPost: fixtures.buildQuery },
  },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: () => undefined,
  useZero: () => ({ context: { memberId: "01JME" } }),
  useZeroQuery: (query: () => unknown) => (query() ? fixtures.circleRow : fixtures.emptyRow),
}));

vi.mock("@reintersect/ui", async (importOriginal) => {
  const ui = await importOriginal<typeof import("@reintersect/ui")>();

  return { ...ui, useIsPhone: () => ({ current: false }) };
});

vi.mock("$lib/components/zero", () => ({
  usePrefetch: () => undefined,
  useZero: () => ({ context: { memberId: "01JME" } }),
  useZeroQuery: (query: () => unknown) => (query() ? fixtures.circleRow : fixtures.emptyRow),
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

beforeEach(() => {
  cleanup();
});

describe("agent mentions rendered through Streamdown", () => {
  it("renders a mid-sentence mention tag as a chip inside the paragraph", async () => {
    render(Harness, {
      content: 'Ask in <Mention type="circle" id="01JCIRCLE" /> for details.',
    });

    const chip = await screen.findByText("Design");
    const paragraph = chip.closest("p");

    expect(paragraph).not.toBeNull();
    expect(paragraph?.textContent).toContain("Ask in");
    expect(paragraph?.textContent).toContain("for details.");
    expect(paragraph?.textContent).not.toContain("<Mention");
  });

  it("marks the chip with the canonical mention data attributes", async () => {
    render(Harness, { content: '<Mention type="circle" id="01JCIRCLE" />' });

    await screen.findByText("Design");
    const chip = document.querySelector('[data-mention-type="circle"]');

    expect(chip).not.toBeNull();
    expect(chip?.getAttribute("data-mention-id")).toBe("01JCIRCLE");
  });

  it("resolves a circle mentioned by slug", async () => {
    render(Harness, { content: '<Mention type="circle" slug="design" />' });

    await screen.findByText("Design");

    expect(document.querySelector('[data-mention-id="01JCIRCLE"]')).not.toBeNull();
  });

  it("never renders a model-supplied label", async () => {
    render(Harness, {
      content: '<Mention type="circle" id="01JCIRCLE" label="Totally Not Design" />',
    });

    await screen.findByText("Design");

    expect(screen.queryByText("Totally Not Design")).toBeNull();
  });

  it("leaves a partial tag invisible while it streams", () => {
    render(Harness, { content: 'Ask in <Mention type="circ' });

    expect(document.body.textContent).toContain("Ask in");
    expect(document.body.textContent).not.toContain("Mention");
  });

  it("renders an unknown mention type as the unknown chip", async () => {
    render(Harness, { content: '<Mention type="workspace" id="01JX" />' });

    const chip = await vi.waitFor(() => {
      const found = document.querySelector('[data-mention-type="unknown"]');

      expect(found).not.toBeNull();

      return found;
    });

    expect(chip?.textContent).toContain("?");
  });
});
