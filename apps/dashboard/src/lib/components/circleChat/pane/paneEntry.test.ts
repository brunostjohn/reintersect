import { describe, expect, it } from "vitest";
import {
  entryPaneKey,
  entryPaneOf,
  restoredPaneHref,
  restoredPaneState,
  visiblePane,
} from "./paneEntry";

const BOARD = new URL("https://app.test/circles/launch/board?q=pricing#chat-message-1");
const POST = { kind: "conversation", postId: "post-1" } as const;
const ABOUT = { kind: "about" } as const;

const entryAt = (url: string, state: App.PageState = {}, canonicalId?: string) =>
  entryPaneOf({ url: new URL(url), state, canonicalId });

describe("entryPaneOf", () => {
  it("knows nothing about a view URL that names no pane", () => {
    expect(entryAt("https://app.test/circles/launch/board")).toEqual({
      known: false,
      restored: false,
      content: undefined,
    });
  });

  it("reads the pane a URL, shallow state or canonical route names", () => {
    expect(entryAt("https://app.test/circles/launch/board?c=post-1").content).toEqual(POST);
    expect(entryAt("https://app.test/circles/launch?about").content).toEqual(ABOUT);
    expect(entryAt("https://app.test/circles/launch", { circlePane: "post-1" }).content).toEqual(
      POST,
    );
    expect(entryAt("https://app.test/circles/launch/conversation/post-1", {}, "post-1")).toEqual({
      known: true,
      restored: false,
      content: POST,
    });
  });

  it("treats an entry closed in place as known and empty", () => {
    expect(entryAt("https://app.test/circles/launch/board?c=post-1", { circlePane: null })).toEqual(
      { known: true, restored: false, content: undefined },
    );
    expect(entryAt("https://app.test/circles/launch?about", { circleAbout: false })).toEqual({
      known: true,
      restored: false,
      content: undefined,
    });
  });

  it("marks a pane pinned from memory as restored", () => {
    expect(
      entryAt("https://app.test/circles/launch/board", {
        circlePane: "post-1",
        circlePaneRestored: true,
      }),
    ).toEqual({ known: true, restored: true, content: POST });
  });
});

describe("visiblePane", () => {
  const unknown = { known: false, restored: false, content: undefined };

  it("shows what the entry names, even on Files", () => {
    const entry = { known: true, restored: false, content: POST };

    expect(visiblePane({ entry, view: "files", remembered: ABOUT })).toEqual({
      content: POST,
      restored: false,
      hidden: false,
    });
  });

  it("falls back to the remembered pane on every view but Files", () => {
    for (const view of ["chat", "conversations", "board", "table", "apps"] as const) {
      expect(visiblePane({ entry: unknown, view, remembered: POST })).toEqual({
        content: POST,
        restored: true,
        hidden: false,
      });
    }

    expect(visiblePane({ entry: unknown, view: "files", remembered: POST })).toEqual({
      content: undefined,
      restored: false,
      hidden: true,
    });
  });

  it("shows nothing when the entry was closed, whatever the memory holds", () => {
    const entry = { known: true, restored: false, content: undefined };

    expect(visiblePane({ entry, view: "board", remembered: POST }).content).toBeUndefined();
  });
});

describe("restoredPaneHref", () => {
  it("adds the pane to the current URL and keeps its search and hash", () => {
    expect(restoredPaneHref(BOARD, POST)).toBe(
      "/circles/launch/board?q=pricing&c=post-1#chat-message-1",
    );
    expect(restoredPaneHref(BOARD, ABOUT)).toBe(
      "/circles/launch/board?q=pricing&about#chat-message-1",
    );
    expect(restoredPaneHref(BOARD, undefined)).toBe(
      "/circles/launch/board?q=pricing#chat-message-1",
    );
  });
});

describe("restoredPaneState", () => {
  it("pins the pane as restored, or the entry as closed", () => {
    const state = { focusComposer: true };

    expect(restoredPaneState(state, POST)).toEqual({
      focusComposer: true,
      circlePane: "post-1",
      circlePaneRestored: true,
    });
    expect(restoredPaneState(state, ABOUT)).toEqual({
      focusComposer: true,
      circleAbout: true,
      circlePaneRestored: true,
    });
    expect(restoredPaneState(state, undefined)).toEqual({ focusComposer: true, circlePane: null });
  });
});

describe("entryPaneKey", () => {
  it("names each pane and the closed state distinctly", () => {
    expect(entryPaneKey(POST)).toBe("conversation:post-1");
    expect(entryPaneKey(ABOUT)).toBe("about");
    expect(entryPaneKey(undefined)).toBe("closed");
  });
});
