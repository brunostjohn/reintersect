import type { JSONContent } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { getBaseExtensions, STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import {
  enterTitleUp,
  holdStoryTitleBackspace,
  holdStoryTitleDelete,
  leaveTitleDown,
  moveIntoStoryBody,
} from "./titleKeymap.ts";

const schema = getSchema(getBaseExtensions({ type: "story" }));

const inline = (text: string): Array<JSONContent> => (text === "" ? [] : [{ type: "text", text }]);

const title = (text: string): JSONContent => ({
  type: STORY_NODE.title,
  attrs: { emoji: "🚀" },
  content: inline(text),
});

const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: inline(text) });

const region = (kind: "now" | "history"): JSONContent => ({
  type: STORY_NODE.region,
  attrs: { kind },
});

const stateAt = (content: ReadonlyArray<JSONContent>, from: number, to = from) => {
  const doc = schema.nodeFromJSON({ type: "doc", content });

  return EditorState.create({ schema, doc, selection: TextSelection.create(doc, from, to) });
};

const pressEnter = (state: EditorState) => {
  const dispatched: Array<Transaction> = [];
  const handled = moveIntoStoryBody(state, (tr) => {
    dispatched.push(tr);
  });

  return { handled, transaction: dispatched.at(0) };
};

const live = (): JSONContent => ({ type: STORY_NODE.live, attrs: { kind: "conversations" } });

const pressArrow = (state: EditorState, press: typeof leaveTitleDown, atEdge = true) => {
  const dispatched: Array<Transaction> = [];
  const handled = press({
    state,
    dispatch: (tr) => {
      dispatched.push(tr);
    },
    endOfTextblock: () => atEdge,
  });

  return { handled, transaction: dispatched.at(0) };
};

describe("moveIntoStoryBody", () => {
  it("moves the caret to the start of the block after the title without splitting it", () => {
    const { handled, transaction } = pressEnter(stateAt([title("Launch"), paragraph("Body")], 4));

    expect(handled).toBe(true);
    expect(transaction?.docChanged).toBe(false);
    expect(transaction?.selection.from).toBe(9);
    expect(transaction?.doc.child(0).textContent).toBe("Launch");
  });

  it("steps past the Now marker into its first block", () => {
    const { transaction } = pressEnter(
      stateAt([title("Launch"), region("now"), paragraph("Now text")], 7),
    );

    expect(transaction?.selection.from).toBe(10);
    expect(transaction?.selection.$from.parent.textContent).toBe("Now text");
  });

  it("adds an empty paragraph under the title when no text block follows", () => {
    const { transaction } = pressEnter(stateAt([title("Launch"), region("now")], 7));

    expect(transaction?.doc.child(1).type.name).toBe("paragraph");
    expect(transaction?.doc.child(2).type.name).toBe(STORY_NODE.region);
    expect(transaction?.selection.from).toBe(9);
  });

  it("leaves Enter alone outside the title", () => {
    const { handled, transaction } = pressEnter(stateAt([title("Launch"), paragraph("Body")], 10));

    expect(handled).toBe(false);
    expect(transaction).toBeUndefined();
  });

  it("reports that it can run without dispatching", () => {
    expect(moveIntoStoryBody(stateAt([title("Launch")], 1))).toBe(true);
  });

  it("opens the writable line above History when the body has no text", () => {
    const { transaction } = pressEnter(
      stateAt([title("Launch"), region("now"), live(), region("history"), paragraph("Old")], 7),
    );

    expect(transaction?.doc.child(1).type.name).toBe("paragraph");
    expect(transaction?.doc.child(2).type.name).toBe(STORY_NODE.region);
    expect(transaction?.selection.$from.parent).toBe(transaction?.doc.child(1));
  });
});

describe("leaveTitleDown", () => {
  it("jumps over hidden blocks from the title's last line into the body", () => {
    const { handled, transaction } = pressArrow(
      stateAt([title("Launch"), live(), paragraph("Body")], 4),
      leaveTitleDown,
    );

    expect(handled).toBe(true);
    expect(transaction?.selection.from).toBe(10);
  });

  it("opens the writable line when the story has no body yet", () => {
    const { transaction } = pressArrow(
      stateAt([title("Launch"), region("now"), live(), region("history")], 4),
      leaveTitleDown,
    );

    expect(transaction?.doc.child(1).type.name).toBe("paragraph");
    expect(transaction?.selection.$from.parent).toBe(transaction?.doc.child(1));
  });

  it("lets the browser keep the column when text sits right under the title", () => {
    const { handled } = pressArrow(
      stateAt([title("Launch"), paragraph("Body")], 4),
      leaveTitleDown,
    );

    expect(handled).toBe(false);
  });

  it("lets the browser move within a wrapped title", () => {
    const { handled } = pressArrow(
      stateAt([title("Launch"), live(), paragraph("Body")], 4),
      leaveTitleDown,
      false,
    );

    expect(handled).toBe(false);
  });

  it("leaves ArrowDown alone in the body", () => {
    const { handled } = pressArrow(
      stateAt([title("Launch"), paragraph("Body")], 10),
      leaveTitleDown,
    );

    expect(handled).toBe(false);
  });
});

describe("enterTitleUp", () => {
  it("lets the browser keep the column when the first block sits under the title", () => {
    const { handled } = pressArrow(stateAt([title("Launch"), paragraph("Body")], 10), enterTitleUp);

    expect(handled).toBe(false);
  });

  it("jumps over hidden blocks to the end of the title", () => {
    const { handled, transaction } = pressArrow(
      stateAt([title("Launch"), live(), paragraph("Body")], 11),
      enterTitleUp,
    );

    expect(handled).toBe(true);
    expect(transaction?.selection.from).toBe(7);
  });

  it("stays out of later blocks", () => {
    const { handled } = pressArrow(
      stateAt([title("Launch"), live(), paragraph("Body"), paragraph("Next")], 17),
      enterTitleUp,
    );

    expect(handled).toBe(false);
  });
});

describe("holdStoryTitleBackspace", () => {
  it("holds Backspace at the start of the title", () => {
    expect(holdStoryTitleBackspace(stateAt([title("Launch"), paragraph("Body")], 1))).toBe(true);
  });

  it("lets Backspace delete inside the title", () => {
    expect(holdStoryTitleBackspace(stateAt([title("Launch"), paragraph("Body")], 4))).toBe(false);
  });

  it("keeps the first block from merging into the title", () => {
    expect(holdStoryTitleBackspace(stateAt([title("Launch"), paragraph("Body")], 9))).toBe(true);
  });

  it("lets an empty first block be removed", () => {
    expect(holdStoryTitleBackspace(stateAt([title("Launch"), paragraph("")], 9))).toBe(false);
  });

  it("ignores range selections", () => {
    expect(holdStoryTitleBackspace(stateAt([title("Launch"), paragraph("Body")], 1, 4))).toBe(
      false,
    );
  });
});

describe("holdStoryTitleDelete", () => {
  it("holds Delete at the end of the title", () => {
    expect(holdStoryTitleDelete(stateAt([title("Launch"), paragraph("Body")], 7))).toBe(true);
  });

  it("lets Delete remove text inside the title", () => {
    expect(holdStoryTitleDelete(stateAt([title("Launch"), paragraph("Body")], 4))).toBe(false);
  });
});
