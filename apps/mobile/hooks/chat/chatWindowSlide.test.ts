/// <reference types="jest" />

import { slidRows } from "./chatWindowSlide";

interface Row {
  id: string;
}

const rowsOf = (keys: string[]) => keys.map((id): Row => ({ id }));
const keyOf = ({ id }: Row) => id;
const ids = (rows: readonly Row[]) => rows.map(keyOf);

describe("slidRows", () => {
  it("keeps the rows a sliding head dropped from its start", () => {
    const shown = rowsOf(["a", "b", "c", "d"]);
    const live = rowsOf(["c", "d", "e"]);

    expect(ids(slidRows({ shown, live, keyOf }))).toEqual(["a", "b"]);
  });

  it("keeps nothing when the head still starts where it did", () => {
    const shown = rowsOf(["a", "b"]);
    const live = rowsOf(["a", "b", "c"]);

    expect(slidRows({ shown, live, keyOf })).toEqual([]);
  });

  it("keeps nothing when the live rows start outside what was shown", () => {
    const shown = rowsOf(["c", "d"]);

    expect(slidRows({ shown, live: rowsOf(["a", "b", "c"]), keyOf })).toEqual([]);
    expect(slidRows({ shown, live: rowsOf(["x", "y"]), keyOf })).toEqual([]);
    expect(slidRows({ shown, live: [], keyOf })).toEqual([]);
  });
});
