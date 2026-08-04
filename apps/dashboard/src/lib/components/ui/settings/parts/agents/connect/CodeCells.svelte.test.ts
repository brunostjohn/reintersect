import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import CodeCells from "$lib/components/ui/settings/parts/agents/connect/CodeCells.svelte";

afterEach(cleanup);

const cellsOf = (container: HTMLElement) =>
  [...container.querySelectorAll("span[aria-hidden='true']")].map((cell) =>
    cell.textContent?.trim(),
  );

describe("CodeCells", () => {
  it("renders one cell per character", () => {
    const { container } = render(CodeCells, { code: "WDJBXKFQ" });

    expect(cellsOf(container)).toStrictEqual(["W", "D", "J", "B", "X", "K", "F", "Q"]);
  });

  it("turns separators into grouping rather than cells", () => {
    const { container } = render(CodeCells, { code: "WDJB-XKFQ" });

    expect(cellsOf(container)).toStrictEqual(["W", "D", "J", "B", "X", "K", "F", "Q"]);
    expect(container.querySelectorAll(".flex.items-center > span").length).toBe(8);
  });

  it("exposes the whole code to assistive tech, since the cells are decorative", () => {
    render(CodeCells, { code: "WDJB-XKFQ" });

    expect(screen.getByRole("group", { name: "Device code WDJB-XKFQ" })).toBeTruthy();
  });

  it("tolerates a code with no separators or unusual spacing", () => {
    const { container } = render(CodeCells, { code: "  AB  CD  " });

    expect(cellsOf(container)).toStrictEqual(["A", "B", "C", "D"]);
  });
});
