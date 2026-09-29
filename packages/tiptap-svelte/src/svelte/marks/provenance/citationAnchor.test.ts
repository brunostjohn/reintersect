// @vitest-environment jsdom

import { afterEach, expect, it, vi } from "vitest";
import { citationAnchor } from "./citationAnchor";

afterEach(() => vi.restoreAllMocks());

it("anchors to the clicked position and wrapped line, following the text when scrolled", () => {
  const element = document.createElement("span");
  const bounds = vi
    .spyOn(element, "getBoundingClientRect")
    .mockReturnValue(new DOMRect(100, 100, 800, 60));
  const lines = [
    new DOMRect(500, 100, 400, 20),
    new DOMRect(100, 120, 800, 20),
    new DOMRect(100, 140, 200, 20),
  ];
  vi.spyOn(element, "getClientRects").mockReturnValue(
    Object.assign(lines, { item: (index: number) => lines[index] ?? null }),
  );

  const first = citationAnchor(element, { clientX: 850, clientY: 110 });
  const last = citationAnchor(element, { clientX: 150, clientY: 150 });
  expect(first.getBoundingClientRect()).toEqual(new DOMRect(850, 100, 0, 20));
  expect(last.getBoundingClientRect()).toEqual(new DOMRect(150, 140, 0, 20));
  expect(last.contextElement).toBe(element);

  bounds.mockReturnValue(new DOMRect(100, 60, 800, 60));
  expect(last.getBoundingClientRect()).toEqual(new DOMRect(150, 100, 0, 20));
});

it("anchors keyboard activation to the start of the citation", () => {
  const element = document.createElement("span");
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 800, 60));
  const lines = [new DOMRect(500, 100, 400, 20), new DOMRect(100, 120, 800, 20)];
  vi.spyOn(element, "getClientRects").mockReturnValue(
    Object.assign(lines, { item: (index: number) => lines[index] ?? null }),
  );

  expect(citationAnchor(element).getBoundingClientRect()).toEqual(new DOMRect(500, 100, 0, 20));
});
