/// <reference types="jest" />

import {
  findFirstUnreadKey,
  movesUnreadAnchor,
  sameUnreadRange,
  unreadPrecedesRows,
} from "./chatUnread";

interface Row {
  id: string;
  author: string;
}

const VIEWER = "me";
const row = (id: string, author = "them"): Row => ({ id, author });
const positionOf = ({ id }: Row) => id;
const isOwn = ({ author }: Row) => author === VIEWER;
const keyOf = ({ id }: Row) => `key-${id}`;
const range = { after: "03", through: "07" };

describe("findFirstUnreadKey", () => {
  it("finds the first row after the read position that someone else wrote", () => {
    const rows = [row("02"), row("03"), row("04", VIEWER), row("05"), row("06")];

    expect(findFirstUnreadKey({ rows, range, positionOf, isOwn, keyOf })).toBe("key-05");
  });

  it("ignores rows past the latest entry captured on open", () => {
    const rows = [row("03"), row("08")];

    expect(findFirstUnreadKey({ rows, range, positionOf, isOwn, keyOf })).toBe(null);
  });

  it("has nothing to mark without a range", () => {
    const rows = [row("05")];

    expect(findFirstUnreadKey({ rows, range: null, positionOf, isOwn, keyOf })).toBe(null);
    expect(findFirstUnreadKey({ rows, range: undefined, positionOf, isOwn, keyOf })).toBe(null);
  });

  it("moves earlier as older pages prepend", () => {
    const loaded = [row("06"), row("07")];
    const prepended = [row("04"), row("05"), ...loaded];

    expect(findFirstUnreadKey({ rows: loaded, range, positionOf, isOwn, keyOf })).toBe("key-06");
    expect(findFirstUnreadKey({ rows: prepended, range, positionOf, isOwn, keyOf })).toBe("key-04");
  });
});

describe("unreadPrecedesRows", () => {
  it("is true when every loaded row is unread and older history exists", () => {
    const rows = [row("05"), row("06")];

    expect(unreadPrecedesRows({ rows, range, positionOf, startProven: false })).toBe(true);
    expect(unreadPrecedesRows({ rows: [], range, positionOf, startProven: false })).toBe(true);
  });

  it("is false once the read position is loaded or history is complete", () => {
    expect(
      unreadPrecedesRows({ rows: [row("03"), row("05")], range, positionOf, startProven: false }),
    ).toBe(false);
    expect(unreadPrecedesRows({ rows: [row("05")], range, positionOf, startProven: true })).toBe(
      false,
    );
    expect(
      unreadPrecedesRows({ rows: [row("05")], range: null, positionOf, startProven: false }),
    ).toBe(false);
  });
});

describe("unread range revisions", () => {
  it("compares ranges by value", () => {
    expect(sameUnreadRange(range, { ...range })).toBe(true);
    expect(sameUnreadRange(null, null)).toBe(true);
    expect(sameUnreadRange(range, { ...range, through: "08" })).toBe(false);
    expect(sameUnreadRange(range, undefined)).toBe(false);
  });

  it("treats only a moved read position as a revision", () => {
    expect(movesUnreadAnchor(range, { ...range, through: "08" })).toBe(false);
    expect(movesUnreadAnchor(range, { ...range, after: "04" })).toBe(true);
    expect(movesUnreadAnchor(null, range)).toBe(true);
    expect(movesUnreadAnchor(range, null)).toBe(true);
  });
});
