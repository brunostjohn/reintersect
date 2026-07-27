// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  shouldOpenMessageContextMenu,
  shouldOpenRichContentContextMenu,
} from "$lib/richContentContextMenu";

describe("shouldOpenRichContentContextMenu", () => {
  it("keeps the native browser menu for images", () => {
    const image = document.createElement("img");

    expect(shouldOpenRichContentContextMenu({ target: image })).toBe(false);
  });

  it("uses the custom menu for other rich-content targets", () => {
    const paragraph = document.createElement("p");

    expect(shouldOpenRichContentContextMenu({ target: paragraph })).toBe(true);
  });

  it.each(["touch", "pen"])("keeps the native menu for %s input", (pointerType) => {
    const paragraph = document.createElement("p");

    expect(shouldOpenRichContentContextMenu({ pointerType, target: paragraph })).toBe(false);
  });

  it("uses the custom menu for mouse input", () => {
    const paragraph = document.createElement("p");

    expect(shouldOpenRichContentContextMenu({ pointerType: "mouse", target: paragraph })).toBe(
      true,
    );
  });
});

describe("shouldOpenMessageContextMenu", () => {
  const makeOptions = ({
    hasEntityActions = false,
    richContentActions,
  }: {
    hasEntityActions?: boolean;
    richContentActions?: {
      resolve: (target: Element, boundary: HTMLElement) => readonly unknown[];
    };
  } = {}) => ({ hasEntityActions, richContentActions });

  it("opens when the message contributes entity actions", () => {
    const boundary = document.createElement("article");
    const target = document.createElement("div");
    boundary.append(target);

    expect(
      shouldOpenMessageContextMenu(
        { currentTarget: boundary, target },
        makeOptions({ hasEntityActions: true }),
      ),
    ).toBe(true);
  });

  it("keeps the native menu for touch even when the message contributes entity actions", () => {
    const boundary = document.createElement("article");
    const target = document.createElement("div");
    boundary.append(target);

    expect(
      shouldOpenMessageContextMenu(
        { currentTarget: boundary, pointerType: "touch", target },
        makeOptions({ hasEntityActions: true }),
      ),
    ).toBe(false);
  });

  it("rejects an empty non-owner message menu", () => {
    const boundary = document.createElement("article");
    const target = document.createElement("div");
    boundary.append(target);

    expect(shouldOpenMessageContextMenu({ currentTarget: boundary, target }, makeOptions())).toBe(
      false,
    );
  });

  it("opens for a link target without entity actions", () => {
    const boundary = document.createElement("article");
    const link = document.createElement("a");
    const target = document.createElement("span");
    link.href = "https://example.com";
    link.append(target);
    boundary.append(link);

    expect(shouldOpenMessageContextMenu({ currentTarget: boundary, target }, makeOptions())).toBe(
      true,
    );
  });

  it("opens for a registered rich-content node without entity actions", () => {
    const boundary = document.createElement("article");
    const node = document.createElement("div");
    const target = document.createElement("span");
    node.append(target);
    boundary.append(node);
    const richContentActions = {
      resolve: (resolvedTarget: Element, resolvedBoundary: HTMLElement) =>
        resolvedTarget === target && resolvedBoundary === boundary ? [{}] : [],
    };

    expect(
      shouldOpenMessageContextMenu(
        { currentTarget: boundary, target },
        makeOptions({ richContentActions }),
      ),
    ).toBe(true);
  });

  it("still keeps the native browser menu for images", () => {
    const boundary = document.createElement("article");
    const image = document.createElement("img");
    boundary.append(image);

    expect(
      shouldOpenMessageContextMenu(
        { currentTarget: boundary, target: image },
        makeOptions({ hasEntityActions: true }),
      ),
    ).toBe(false);
  });
});
