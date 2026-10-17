/// <reference types="jest" />

import { tileRows } from "./photoDrawerRows";

const tile = (key: string) => ({ key });

describe("photo drawer rows", () => {
  it("chunks tiles into rows keyed by their first tile", () => {
    expect(tileRows([tile("camera"), tile("library"), tile("a"), tile("b"), tile("c")], 4)).toEqual(
      [
        { key: "camera", tiles: [tile("camera"), tile("library"), tile("a"), tile("b")] },
        { key: "c", tiles: [tile("c")] },
      ],
    );
  });

  it("keeps earlier row keys stable when a page appends tiles", () => {
    const first = tileRows([tile("camera"), tile("library"), tile("a"), tile("b"), tile("c")], 4);
    const grown = tileRows(
      [tile("camera"), tile("library"), tile("a"), tile("b"), tile("c"), tile("d")],
      4,
    );

    expect(grown.map(({ key }) => key)).toEqual(first.map(({ key }) => key));
    expect(grown[1]?.tiles).toEqual([tile("c"), tile("d")]);
  });

  it("returns no rows for no tiles", () => {
    expect(tileRows([], 4)).toEqual([]);
  });
});
