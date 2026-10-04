import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import BlobatarAvatar from "./BlobatarAvatar.svelte";

afterEach(cleanup);

const imageOf = (container: HTMLElement) => container.querySelector("img");

const markupOf = (container: HTMLElement) =>
  decodeURIComponent(imageOf(container)?.getAttribute("src") ?? "");

const fillsOf = (container: HTMLElement) =>
  [...markupOf(container).matchAll(/fill='([^']+)'/g)].map((match) => match[1] ?? "");

const sweep = Array.from({ length: 200 }, (_, index) => `agent-${index}`);

describe("BlobatarAvatar", () => {
  it("paints every creature in a facehash colour with facehash's ink", () => {
    const allowed = new Set<string>([...DEFAULT_COLORS, "#000000"]);

    for (const id of sweep) {
      const { container } = render(BlobatarAvatar, { id });
      const fills = fillsOf(container);

      expect(fills.length).toBeGreaterThan(0);
      expect(fills.filter((fill) => !allowed.has(fill))).toEqual([]);
      cleanup();
    }
  });

  it("gives an id the colour facehash would give it", () => {
    for (const id of ["agent-researcher", "agent-triage", "hopper"]) {
      const { container } = render(BlobatarAvatar, { id });

      expect(fillsOf(container)[0]).toBe(getColor(DEFAULT_COLORS, stringHash(id)));
      cleanup();
    }
  });

  it("renders the same creature for the same id and a different one otherwise", () => {
    const first = render(BlobatarAvatar, { id: "agent-triage" });
    const source = markupOf(first.container);
    cleanup();

    const again = render(BlobatarAvatar, { id: "agent-triage" });
    expect(markupOf(again.container)).toBe(source);
    cleanup();

    const other = render(BlobatarAvatar, { id: "agent-researcher" });
    expect(markupOf(other.container)).not.toBe(source);
  });

  it("occupies the same box as the facehash avatar", () => {
    const { container } = render(BlobatarAvatar, { id: "agent-triage" });
    const root = container.firstElementChild;

    expect(root?.className).toContain("size-10");
    expect(root?.className).toContain("shrink-0");
    expect(root?.className).toContain("rounded-full");
  });

  it("scopes the idle-motion pause to a hover-animated avatar's wrapper", () => {
    const { container } = render(BlobatarAvatar, { id: "agent-triage", animate: "hover" });

    expect(container.firstElementChild?.classList.contains("blobatar-avatar")).toBe(true);
    expect(container.querySelector(".mo-root")).not.toBeNull();
  });

  it("lets a caller override the box size", () => {
    const { container } = render(BlobatarAvatar, { id: "agent-triage", class: "size-6" });
    const root = container.firstElementChild;

    expect(root?.className).toContain("size-6");
    expect(root?.className).not.toContain("size-10");
  });

  it("renders only phrasing elements so it can sit inside a line of text", () => {
    for (const loading of [false, true]) {
      const { container } = render(BlobatarAvatar, { id: "agent-triage", loading });

      expect(container.firstElementChild?.tagName).toBe("SPAN");
      expect(container.querySelector("div")).toBeNull();
      cleanup();
    }
  });

  it("shows a skeleton instead of the creature while loading", () => {
    const { container } = render(BlobatarAvatar, { id: "agent-triage", loading: true });

    expect(imageOf(container)).toBeNull();
    expect(container.querySelector(".shimmer-block")).not.toBeNull();
  });

  it("is decorative without a name and labelled with one", () => {
    const bare = render(BlobatarAvatar, { id: "agent-triage" });
    expect(imageOf(bare.container)?.getAttribute("alt")).toBe("");
    cleanup();

    const named = render(BlobatarAvatar, { id: "agent-triage", name: "Scout" });
    expect(imageOf(named.container)?.getAttribute("alt")).toBe("Scout");
  });

  it("renders inline svg with a motion root only when animating", () => {
    const still = render(BlobatarAvatar, { id: "agent-triage" });
    expect(imageOf(still.container)).not.toBeNull();
    expect(still.container.querySelector(".mo-root")).toBeNull();
    cleanup();

    const alive = render(BlobatarAvatar, { id: "agent-triage", animate: "hover" });
    expect(imageOf(alive.container)).toBeNull();
    expect(alive.container.querySelector("svg .mo-root")).not.toBeNull();
  });

  it("seeds motion timing per id so a grid does not breathe in unison", () => {
    const first = render(BlobatarAvatar, { id: "agent-triage", animate: "hover" });
    const source = first.container.querySelector("svg")?.getAttribute("style") ?? "";
    cleanup();

    const other = render(BlobatarAvatar, { id: "agent-researcher", animate: "hover" });

    expect(source).toContain("--mo-blink");
    expect(other.container.querySelector("svg")?.getAttribute("style")).not.toBe(source);
  });
});
