import type { AnchorSurfaceActions, SelectionAnchorTarget } from "./types.ts";
import { createTextAnchor, TEXT_ANCHOR_EXACT_MAX_LENGTH } from "@reintersect/tiptap/isomorphic";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SelectionAnchorState } from "./selectionAnchor.svelte";
import { readMagneticSpan, readSelectionAnchor } from "./selectionSnap.ts";

const ACTIONS: AnchorSurfaceActions = {
  teamId: "team-1",
  canReact: () => true,
  react: () => undefined,
};

const datasetTarget = (container: HTMLElement): SelectionAnchorTarget | null => {
  const { anchorKind, anchorId, anchorPostId, anchorTeamId, anchorRootReplyId } = container.dataset;
  if (!(anchorId && anchorPostId && anchorTeamId)) return null;
  if (anchorKind !== "post" && anchorKind !== "reply") return null;

  return {
    kind: anchorKind,
    id: anchorId,
    postId: anchorPostId,
    teamId: anchorTeamId,
    rootReplyId: anchorRootReplyId ?? null,
    actions: ACTIONS,
  };
};

const POST_BODY = `
  <div data-anchor-kind="post" data-anchor-id="post-1" data-anchor-post-id="post-1" data-anchor-team-id="team-1">
    <p>Ship it <strong>by Friday</strong> please</p>
  </div>
  <div data-anchor-kind="reply" data-anchor-id="reply-2" data-anchor-post-id="post-1" data-anchor-team-id="team-1" data-anchor-root-reply-id="reply-1">
    <p>Agreed, Friday works</p>
  </div>
`;

const containerText = (selector: string) => {
  const paragraph = document.querySelector(`${selector} p`);
  if (!paragraph?.firstChild) throw new Error(`missing fixture paragraph for ${selector}`);

  return paragraph.firstChild;
};

interface SelectOptions {
  readonly start: Node;
  readonly startOffset: number;
  readonly end: Node;
  readonly endOffset: number;
}

const select = ({ start, startOffset, end, endOffset }: SelectOptions) => {
  const range = document.createRange();
  const selection = document.getSelection();

  range.setStart(start, startOffset);
  range.setEnd(end, endOffset);
  selection?.removeAllRanges();
  selection?.addRange(range);
  return selection;
};

beforeAll(() => {
  Range.prototype.getBoundingClientRect = () =>
    DOMRect.fromRect({ x: 0, y: 0, width: 0, height: 0 });
});

afterEach(() => {
  document.getSelection()?.removeAllRanges();
  document.body.innerHTML = "";
});

describe("readSelectionAnchor", () => {
  it("returns the anchor and target for a selection inside one container", () => {
    document.body.innerHTML = POST_BODY;
    const text = containerText('[data-anchor-kind="reply"]');

    const current = readSelectionAnchor(
      select({ start: text, startOffset: 8, end: text, endOffset: 14 }),
      datasetTarget,
    );

    expect(current?.anchor).toEqual({
      exact: "Friday",
      prefix: "Agreed, ",
      suffix: " works\n",
      start: 8,
    });
    expect(current?.target).toEqual({
      kind: "reply",
      id: "reply-2",
      postId: "post-1",
      teamId: "team-1",
      rootReplyId: "reply-1",
      actions: ACTIONS,
    });
    expect(current?.text).toBe("Friday");
  });

  it("returns a post target without a thread root", () => {
    document.body.innerHTML = POST_BODY;
    const text = containerText('[data-anchor-kind="post"]');

    const current = readSelectionAnchor(
      select({ start: text, startOffset: 0, end: text, endOffset: 4 }),
      datasetTarget,
    );

    expect(current?.target).toMatchObject({ kind: "post", id: "post-1", rootReplyId: null });
    expect(current?.anchor.exact).toBe("Ship");
  });

  it("rejects selections whose endpoints sit in different containers", () => {
    document.body.innerHTML = POST_BODY;

    const selection = select({
      start: containerText('[data-anchor-kind="post"]'),
      startOffset: 2,
      end: containerText('[data-anchor-kind="reply"]'),
      endOffset: 4,
    });

    expect(readSelectionAnchor(selection, datasetTarget)).toBeNull();
  });

  it("rejects whitespace-only selections", () => {
    document.body.innerHTML = POST_BODY;
    const text = containerText('[data-anchor-kind="reply"]');

    expect(
      readSelectionAnchor(
        select({ start: text, startOffset: 7, end: text, endOffset: 8 }),
        datasetTarget,
      ),
    ).toBeNull();
  });

  it("rejects collapsed selections", () => {
    document.body.innerHTML = POST_BODY;
    const text = containerText('[data-anchor-kind="post"]');

    expect(
      readSelectionAnchor(
        select({ start: text, startOffset: 3, end: text, endOffset: 3 }),
        datasetTarget,
      ),
    ).toBeNull();
    expect(readSelectionAnchor(null, datasetTarget)).toBeNull();
  });

  it("rejects selections longer than the anchor cap", () => {
    const longText = "a".repeat(TEXT_ANCHOR_EXACT_MAX_LENGTH + 1);
    document.body.innerHTML = `<div data-anchor-kind="post" data-anchor-id="post-1" data-anchor-post-id="post-1" data-anchor-team-id="team-1"><p>${longText}</p></div>`;
    const text = containerText('[data-anchor-kind="post"]');

    const selection = select({
      start: text,
      startOffset: 0,
      end: text,
      endOffset: longText.length,
    });

    expect(readSelectionAnchor(selection, datasetTarget)).toBeNull();
  });

  it("rejects selections outside any anchor container", () => {
    document.body.innerHTML = "<p>Loose text</p>";
    const text = document.querySelector("p")?.firstChild;
    if (!text) throw new Error("missing loose paragraph");

    expect(
      readSelectionAnchor(
        select({ start: text, startOffset: 0, end: text, endOffset: 5 }),
        datasetTarget,
      ),
    ).toBeNull();
  });
});

describe("word snapping", () => {
  it("snaps a mid-word selection to whole words and reports the word snap", () => {
    document.body.innerHTML = POST_BODY;
    const text = containerText('[data-anchor-kind="reply"]');

    const current = readSelectionAnchor(
      select({ start: text, startOffset: 10, end: text, endOffset: 17 }),
      datasetTarget,
    );

    expect(current?.anchor.exact).toBe("Friday works");
    expect(current?.text).toBe("Friday works");
    expect(current?.range.toString()).toBe("Friday works");
    expect(current?.own.anchor).toEqual(current?.anchor);
    expect(current?.snap).toBe("word");
    expect(current?.magnetic).toBeNull();
  });

  it("reports no snap for a selection already on word boundaries", () => {
    document.body.innerHTML = POST_BODY;
    const text = containerText('[data-anchor-kind="reply"]');

    const current = readSelectionAnchor(
      select({ start: text, startOffset: 8, end: text, endOffset: 14 }),
      datasetTarget,
    );

    expect(current?.snap).toBe("none");
  });
});

const SENTENCE = "We agreed to ship the new onboarding checklist on Friday";
const SENTENCE_BODY = `<div data-anchor-kind="post" data-anchor-id="post-1" data-anchor-post-id="post-1" data-anchor-team-id="team-1"><p>${SENTENCE}</p></div>`;

const sentenceAnchor = (exact: string) => {
  const text = `${SENTENCE}\n`;
  const start = text.indexOf(exact);

  return createTextAnchor({ text, start, end: start + exact.length });
};

const fakeHandle = (anchors: ReadonlyArray<{ key: string; exact: string }>) => ({
  target: () => null,
  anchors: () => anchors.map(({ key, exact }) => ({ key, anchor: sentenceAnchor(exact) })),
  setSelectionTarget: vi.fn(),
  setPreview: vi.fn(),
});

const sentenceSetup = (anchors: ReadonlyArray<{ key: string; exact: string }>) => {
  document.body.innerHTML = SENTENCE_BODY;
  const container = document.querySelector<HTMLElement>("[data-anchor-kind]");
  if (!container) throw new Error("missing sentence container");

  const state = new SelectionAnchorState();
  const handle = fakeHandle(anchors);
  const unregister = state.registerContainer(container, handle);

  return { state, handle, unregister };
};

const sentenceText = () => containerText('[data-anchor-kind="post"]');

const pickSelection = (state: SelectionAnchorState, text: Node, [start, end]: [number, number]) => {
  const current = readSelectionAnchor(
    select({ start: text, startOffset: start, end: text, endOffset: end }),
    datasetTarget,
  );
  if (!current) throw new Error("fixture selection did not produce an anchor");

  state.requestPicker(current);
  return state.current;
};

const offsetsOf = (exact: string): [number, number] => {
  const start = SENTENCE.indexOf(exact);

  return [start, start + exact.length];
};

describe("SelectionAnchorState magnetic snapping", () => {
  const PASSAGE = "ship the new onboarding checklist on Friday";

  it("adopts the nearly same reacted range and brightens it without a preview", () => {
    const { state, handle } = sentenceSetup([
      { key: "passage", exact: PASSAGE },
      { key: "word", exact: "onboarding" },
    ]);

    const current = pickSelection(
      state,
      sentenceText(),
      offsetsOf("hip the new onboarding checklist on"),
    );

    expect(current?.own.anchor.exact).toBe("ship the new onboarding checklist on");
    expect(current?.magnetic?.key).toBe("passage");
    expect(current?.anchor).toEqual(sentenceAnchor(PASSAGE));
    expect(current?.text).toBe(PASSAGE);
    expect(current?.snap).toBe("existing");
    expect(handle.setSelectionTarget).toHaveBeenLastCalledWith("passage");
    expect(handle.setPreview).toHaveBeenLastCalledWith(null);
  });

  it("keeps a clearly different range as its own and previews it", () => {
    const { state, handle } = sentenceSetup([{ key: "passage", exact: PASSAGE }]);

    const current = pickSelection(state, sentenceText(), offsetsOf("onboarding"));

    expect(current?.magnetic).toBeNull();
    expect(current?.anchor.exact).toBe("onboarding");
    expect(current?.snap).toBe("none");
    expect(handle.setSelectionTarget).toHaveBeenLastCalledWith(null);
    expect(handle.setPreview).toHaveBeenLastCalledWith(current?.own.range);
  });

  it("picks the candidate with the highest overlap", () => {
    const { state } = sentenceSetup([
      { key: "shorter", exact: "the new onboarding checklist" },
      { key: "closest", exact: "the new onboarding checklist on" },
    ]);

    const current = pickSelection(
      state,
      sentenceText(),
      offsetsOf("the new onboarding checklist on"),
    );

    expect(current?.magnetic?.key).toBe("closest");
  });

  it("toggles between the magnetic and own ranges without reading the selection again", () => {
    const { state, handle } = sentenceSetup([{ key: "passage", exact: PASSAGE }]);
    const joined = pickSelection(
      state,
      sentenceText(),
      offsetsOf("ship the new onboarding checklist on"),
    );

    document.getSelection()?.removeAllRanges();
    state.useOwnSelection(true);

    expect(state.current?.useOwn).toBe(true);
    expect(state.current?.anchor).toEqual(joined?.own.anchor);
    expect(state.current?.snap).toBe("none");
    expect(handle.setSelectionTarget).toHaveBeenLastCalledWith(null);
    expect(handle.setPreview).toHaveBeenLastCalledWith(joined?.own.range);

    state.useOwnSelection(false);

    expect(state.current?.snap).toBe("existing");
    expect(state.current?.anchor).toEqual(sentenceAnchor(PASSAGE));
    expect(handle.setSelectionTarget).toHaveBeenLastCalledWith("passage");
  });

  it("resolves a menu selection to the same joined range the picker reacts to", () => {
    const { state, handle } = sentenceSetup([{ key: "passage", exact: PASSAGE }]);
    const text = sentenceText();
    const [start, end] = offsetsOf("hip the new onboarding checklist on");
    const selected = readSelectionAnchor(
      select({ start: text, startOffset: start, end: text, endOffset: end }),
      datasetTarget,
    );
    if (!selected) throw new Error("fixture selection did not produce an anchor");

    const resolved = state.resolve(selected);

    expect(resolved.anchor).toEqual(sentenceAnchor(PASSAGE));
    expect(resolved.text).toBe(PASSAGE);
    expect(state.current).toBeNull();
    expect(handle.setSelectionTarget).not.toHaveBeenCalled();

    state.requestPicker(selected);

    expect(state.current?.anchor).toEqual(resolved.anchor);
  });

  it("resolves to the shown selection when the person kept their own range", () => {
    const { state } = sentenceSetup([{ key: "passage", exact: PASSAGE }]);
    const joined = pickSelection(
      state,
      sentenceText(),
      offsetsOf("ship the new onboarding checklist on"),
    );
    if (!joined) throw new Error("fixture selection did not produce an anchor");

    state.useOwnSelection(true);

    expect(state.resolve(joined).anchor).toEqual(joined.own.anchor);
  });

  it("ignores a reacted range that only resolves by relocation", () => {
    document.body.innerHTML = SENTENCE_BODY;
    const container = document.querySelector<HTMLElement>("[data-anchor-kind]");
    if (!container) throw new Error("missing sentence container");
    const own = sentenceAnchor("ship the new onboarding checklist on");

    expect(
      readMagneticSpan({
        container,
        own,
        candidates: [{ key: "moved", anchor: { ...sentenceAnchor(PASSAGE), start: 3 } }],
      }),
    ).toBeNull();
    expect(
      readMagneticSpan({
        container,
        own,
        candidates: [{ key: "passage", anchor: sentenceAnchor(PASSAGE) }],
      })?.key,
    ).toBe("passage");
  });

  it("resets the feedback on clear and on unregister", () => {
    const { state, handle, unregister } = sentenceSetup([{ key: "passage", exact: PASSAGE }]);

    pickSelection(state, sentenceText(), offsetsOf("ship the new onboarding checklist on"));
    state.clear();

    expect(state.current).toBeNull();
    expect(handle.setSelectionTarget).toHaveBeenLastCalledWith(null);
    expect(handle.setPreview).toHaveBeenLastCalledWith(null);

    pickSelection(state, sentenceText(), offsetsOf("onboarding"));
    handle.setPreview.mockClear();
    unregister();

    expect(handle.setPreview).toHaveBeenCalledWith(null);

    handle.setPreview.mockClear();
    state.clear();

    expect(handle.setPreview).not.toHaveBeenCalled();
  });
});

describe("SelectionAnchorState targets", () => {
  const SURFACE_BODY = `<div data-anchor-kind="callSegment" data-anchor-id="4"><p>${SENTENCE}</p></div>`;

  const surfaceSetup = () => {
    document.body.innerHTML = SURFACE_BODY;
    const container = document.querySelector<HTMLElement>("[data-anchor-kind]");
    if (!container) throw new Error("missing surface container");

    const range = document.createRange();
    const text = containerText('[data-anchor-kind="callSegment"]');
    const [start, end] = offsetsOf("onboarding checklist");

    range.setStart(text, start);
    range.setEnd(text, end);
    return { container, range, state: new SelectionAnchorState() };
  };

  it("reads nothing from a container no surface registered", () => {
    const { range, state } = surfaceSetup();

    expect(state.readRange(range)).toBeNull();
  });

  it("reads the registered surface target with its actions", () => {
    const { container, range, state } = surfaceSetup();
    const target: SelectionAnchorTarget = {
      kind: "surface",
      id: "seg:4",
      copySource: null,
      actions: ACTIONS,
    };

    const unregister = state.registerContainer(container, {
      ...fakeHandle([]),
      target: () => target,
    });
    const current = state.readRange(range);

    expect(current?.target).toBe(target);
    expect(current?.anchor.exact).toBe("onboarding checklist");

    unregister();

    expect(state.readRange(range)).toBeNull();
  });
});
