// @vitest-environment jsdom

import type { NodeViewProps } from "@tiptap/core";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import type { ReferenceBlockAction } from "./types";
import { copyTextToClipboard } from "@reintersect/ui/clipboard";
import { flushSync, mount, unmount } from "svelte";
import { toast } from "svelte-sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TIPTAP_NODE_VIEW } from "#lib/svelte/keys.ts";
import Component from "./Component.svelte";

interface CapturedBlockProps {
  editable?: boolean;
  selected?: boolean;
  onAction?: (action: ReferenceBlockAction) => void;
}

const captured = vi.hoisted(() => ({ props: undefined as CapturedBlockProps | undefined }));

vi.mock("./ReferenceBlock.svelte", () => ({
  default: (_anchor: unknown, props: CapturedBlockProps) => {
    captured.props = props;
  },
}));
vi.mock("@reintersect/ui/clipboard", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  copyTextToClipboard: vi.fn(),
}));
vi.mock("svelte-sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const ATTRS = {
  provider: "linear",
  identifier: "REI-123",
  url: "https://linear.app/acme/issue/REI-123",
  title: "Fix retries",
} as const;

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  captured.props = undefined;
  vi.clearAllMocks();
});

const render = (commandResult = true) => {
  const setReferenceDisplay = vi.fn(() => commandResult);
  const removeReference = vi.fn(() => commandResult);
  const onReferenceDisplayChanged = vi.fn();
  const requestRefresh = vi.fn(() => Promise.resolve());
  const adapter = {
    onReferenceDisplayChanged,
    requestRefresh,
  } as unknown as ExternalReferenceAdapter;
  const props = {
    node: { attrs: ATTRS },
    selected: true,
    editor: { isEditable: true, commands: { setReferenceDisplay, removeReference } },
    getPos: () => 7,
  } as unknown as NodeViewProps;

  mounted.push(
    mount(Component, {
      target: document.body,
      props,
      context: new Map<unknown, unknown>([
        [TIPTAP_NODE_VIEW, { onDragStart: () => undefined }],
        [Symbol.for("@reintersect/tiptap/external-reference-adapter"), adapter],
      ]),
    }),
  );
  flushSync();

  const onAction = captured.props?.onAction;
  if (!onAction) throw new Error("block did not receive onAction");

  return {
    onAction,
    setReferenceDisplay,
    removeReference,
    onReferenceDisplayChanged,
    requestRefresh,
  };
};

describe("reference block node view", () => {
  it("renders a draggable block node view with the editor state", () => {
    render();

    const wrapper = document.querySelector("[data-node-view-wrapper]");
    expect(wrapper?.classList.contains("block-node")).toBe(true);
    expect(wrapper?.hasAttribute("data-drag-handle")).toBe(true);
    expect(captured.props).toMatchObject({ editable: true, selected: true });
  });

  it.each(["chip", "link"] as const)("switches the block to a %s", (to) => {
    const { onAction, setReferenceDisplay, onReferenceDisplayChanged } = render();

    onAction(to);

    expect(setReferenceDisplay).toHaveBeenCalledWith({ pos: 7, display: to });
    expect(onReferenceDisplayChanged).toHaveBeenCalledWith({
      provider: "linear",
      from: "block",
      to,
      url: ATTRS.url,
    });
  });

  it("does not report a switch the editor refused", () => {
    const { onAction, onReferenceDisplayChanged } = render(false);

    onAction("chip");

    expect(onReferenceDisplayChanged).not.toHaveBeenCalled();
  });

  it("removes the reference", () => {
    const { onAction, removeReference } = render();

    onAction("remove");

    expect(removeReference).toHaveBeenCalledWith({ pos: 7 });
  });

  it("requests a refresh for the block's target", () => {
    const { onAction, requestRefresh } = render();

    onAction("refresh");

    expect(requestRefresh).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "linear", identifier: "REI-123" }),
    );
  });

  it("copies the link and confirms with a toast", async () => {
    vi.mocked(copyTextToClipboard).mockResolvedValue(undefined);
    const { onAction } = render();

    onAction("copy");
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith("Link copied"));

    expect(copyTextToClipboard).toHaveBeenCalledWith(ATTRS.url);
  });

  it("says when the link did not copy", async () => {
    vi.mocked(copyTextToClipboard).mockRejectedValue(new Error("denied"));
    const { onAction } = render();

    onAction("copy");

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Link didn’t copy. Try again."),
    );
  });
});
