import { describe, expect, it } from "vitest";
import { columnsMinWidth, columnTrackCount } from "./columns.ts";

const THREAD_CONTENT_PX = 526;

describe("columnsMinWidth", () => {
  it("fits each track at its minimum plus the group gap between tracks", () => {
    expect(columnsMinWidth(2)).toBe(424);
    expect(columnsMinWidth(3)).toBe(648);
  });
});

describe("columnTrackCount", () => {
  it("keeps all columns side by side or stacks them, never two plus one", () => {
    expect(columnTrackCount({ count: 2, width: THREAD_CONTENT_PX })).toBe(2);
    expect(columnTrackCount({ count: 3, width: THREAD_CONTENT_PX })).toBe(1);
    expect(columnTrackCount({ count: 3, width: 648 })).toBe(3);
    expect(columnTrackCount({ count: 2, width: 423 })).toBe(1);
  });
});
