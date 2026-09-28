import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { typingIndicatorDevTools } from "$lib/devtools/typingIndicatorDevTools.svelte";
import TypersWrapperPlayground from "./TypersWrapperPlayground.svelte";

vi.mock("$lib/utils", () => ({
  dev: true,
  wrapApollo: (key: string | null | undefined) => (key ? `https://apollo.test/${key}` : undefined),
}));
vi.mock("svelte/motion", () => ({ prefersReducedMotion: { current: true } }));

const ALEX = { id: "alex", firstName: "Alex", lastName: "Morgan" };
const JORDAN = { id: "jordan", firstName: "Jordan", lastName: "Lee" };
const STAMP = 1_756_000_000_000;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  typingIndicatorDevTools.setWorkspace("workspace");
  typingIndicatorDevTools.selectedMemberCount = 0;
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    value: () => [],
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("typing member continuity", () => {
  it("resolves simulated workspace IDs through Zero and gives live typing precedence", async () => {
    typingIndicatorDevTools.setWorkspaceMembers("workspace", [{ id: "alex", name: "Alex" }]);
    typingIndicatorDevTools.selectedMemberCount = 1;
    const view = render(TypersWrapperPlayground, { typers: [], profiles: [ALEX, JORDAN] });
    expect(view.container.textContent).toContain("Alex");
    expect(view.container.textContent).not.toContain("Jordan");

    await view.rerender({ typers: ["jordan"] });
    expect(view.container.textContent).not.toContain("Alex");
    expect(view.container.textContent).toContain("Jordan");
  });

  it("keeps an existing typer while a second member query loads, then merges client data", async () => {
    const view = render(TypersWrapperPlayground, { typers: ["alex"], profiles: [ALEX] });
    expect(view.container.textContent).toContain("Alex");

    await view.rerender({ typers: ["alex", "jordan"], profiles: [], state: "loading" });
    expect(view.container.textContent).toContain("Alex");

    await view.rerender({ profiles: [JORDAN] });
    expect(view.container.textContent).toContain("Alex");
    expect(view.container.textContent).toContain("Jordan");

    await view.rerender({ profiles: [{ ...ALEX, firstName: "Alexandra" }] });
    expect(view.container.textContent).toContain("Alexandra");
    expect(view.container.textContent).toContain("Jordan");
  });

  it("preserves profiles on incomplete empty and error results, clearing only on complete empty", async () => {
    const view = render(TypersWrapperPlayground, { typers: ["alex"], profiles: [ALEX] });
    await view.rerender({ profiles: [], state: "loading" });
    expect(view.container.textContent).toContain("Alex");

    await view.rerender({ state: "error" });
    expect(view.container.textContent).toContain("Alex");

    await view.rerender({ state: "complete" });
    expect(view.container.textContent).not.toContain("Alex");
  });

  it("removes departed typers during loading and does not resurrect them from the cache", async () => {
    const view = render(TypersWrapperPlayground, {
      typers: ["alex", "jordan"],
      profiles: [ALEX, JORDAN],
    });
    await view.rerender({ typers: ["jordan"], profiles: [], state: "loading" });
    expect(view.container.textContent).not.toContain("Alex");
    expect(view.container.textContent).toContain("Jordan");

    await view.rerender({ typers: [] });
    expect(view.container.textContent).not.toContain("Jordan");

    await view.rerender({ typers: ["alex", "jordan"] });
    expect(view.container.textContent).not.toContain("Alex");
    expect(view.container.textContent).not.toContain("Jordan");
  });

  it("drops missing profiles when a partial result becomes complete", async () => {
    const view = render(TypersWrapperPlayground, {
      typers: ["alex", "jordan"],
      profiles: [ALEX, JORDAN],
    });
    await view.rerender({ profiles: [JORDAN], state: "loading" });
    expect(view.container.textContent).toContain("Alex");

    await view.rerender({ state: "complete" });
    expect(view.container.textContent).not.toContain("Alex");
    expect(view.container.textContent).toContain("Jordan");
  });

  it("renders the avatar rung for stamped typers and the bare original otherwise", () => {
    const view = render(TypersWrapperPlayground, {
      typers: ["alex", "jordan"],
      profiles: [
        { ...ALEX, image: "avatars/alex.png", imageTransformedAt: STAMP },
        { ...JORDAN, image: "avatars/jordan.png", imageTransformedAt: null },
      ],
    });
    const [alex, jordan] = view.container.querySelectorAll("img");

    expect(alex?.getAttribute("srcset")).toContain(
      "https://apollo.test/avatars/alex.png__v/w64.webp 64w",
    );
    expect(alex?.getAttribute("sizes")).toBe("24px");
    expect(jordan?.getAttribute("src")).toBe("https://apollo.test/avatars/jordan.png");
    expect(jordan?.hasAttribute("srcset")).toBe(false);
  });
});

describe("agent typing", () => {
  it("never sends the agent id to the members query", () => {
    const onMembersQuery = vi.fn();
    render(TypersWrapperPlayground, {
      typers: ["alex", CIRCLE_AGENT_ACTOR_ID, "jordan"],
      profiles: [ALEX, JORDAN],
      onMembersQuery,
    });

    expect(onMembersQuery).toHaveBeenCalledWith(["alex", "jordan"]);
    for (const [typers] of onMembersQuery.mock.calls) {
      expect(typers).not.toContain(CIRCLE_AGENT_ACTOR_ID);
    }
  });

  it("shows the agent alone without querying members", () => {
    const onMembersQuery = vi.fn();
    const view = render(TypersWrapperPlayground, {
      typers: [CIRCLE_AGENT_ACTOR_ID],
      onMembersQuery,
    });

    expect(onMembersQuery).not.toHaveBeenCalled();
    expect(view.container.textContent).toContain("Reintersect is typing…");
    expect(view.container.querySelectorAll("[data-typing-avatar]")).toHaveLength(1);
  });

  it("orders people first and the agent last", () => {
    const view = render(TypersWrapperPlayground, {
      typers: [CIRCLE_AGENT_ACTOR_ID, "alex", "jordan"],
      profiles: [ALEX, JORDAN],
    });

    expect(view.container.textContent).toContain(
      "Alex Morgan, Jordan Lee and Reintersect are typing…",
    );
    expect(view.container.querySelectorAll("[data-typing-avatar]")).toHaveLength(3);
  });

  it("keeps the agent present while the members query loads", async () => {
    const view = render(TypersWrapperPlayground, {
      typers: ["alex", CIRCLE_AGENT_ACTOR_ID],
      state: "loading",
    });
    expect(view.container.textContent).toContain("Reintersect is typing…");

    await view.rerender({ profiles: [ALEX] });
    expect(view.container.textContent).toContain("Alex Morgan and Reintersect are typing…");

    await view.rerender({ typers: ["alex", "jordan", CIRCLE_AGENT_ACTOR_ID], profiles: [] });
    expect(view.container.textContent).toContain("Alex Morgan and Reintersect are typing…");
  });

  it("still resolves forced devtools typers through the members query", () => {
    typingIndicatorDevTools.setWorkspaceMembers("workspace", [{ id: "alex", name: "Alex" }]);
    typingIndicatorDevTools.selectedMemberCount = 1;
    const onMembersQuery = vi.fn();
    const view = render(TypersWrapperPlayground, {
      typers: [],
      profiles: [ALEX],
      onMembersQuery,
    });

    expect(onMembersQuery).toHaveBeenCalledWith(["alex"]);
    expect(view.container.textContent).toContain("Alex Morgan is typing…");
    expect(view.container.textContent).not.toContain("Reintersect");
  });
});
