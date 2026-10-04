import { describe, expect, it } from "vitest";
import { partnersView } from "./partnersView";

const ACTIVE = { status: "active", failedStage: null } as const;

const CREATION_FAILED = { status: "failed", failedStage: "circles" } as const;

describe("partnersView", () => {
  it("loads until the import row arrives", () => {
    expect(partnersView({ row: undefined, connect: true, reviewing: false, entries: 0 })).toBe(
      "loading",
    );
  });

  it("shows the circle creation failure before anything else", () => {
    expect(
      partnersView({ row: CREATION_FAILED, connect: true, reviewing: false, entries: 3 }),
    ).toBe("creationFailed");
    expect(
      partnersView({ row: CREATION_FAILED, connect: false, reviewing: false, entries: 0 }),
    ).toBe("creationFailed");
  });

  it("passes through quietly while Connect is off or still resolving", () => {
    expect(partnersView({ row: ACTIVE, connect: false, reviewing: false, entries: 3 })).toBe(
      "passThrough",
    );
    expect(partnersView({ row: ACTIVE, connect: undefined, reviewing: false, entries: 3 })).toBe(
      "passThrough",
    );
  });

  it("offers the switches, the empty note, or the saved choices", () => {
    expect(partnersView({ row: ACTIVE, connect: true, reviewing: false, entries: 3 })).toBe(
      "choosing",
    );
    expect(partnersView({ row: ACTIVE, connect: true, reviewing: false, entries: 0 })).toBe(
      "empty",
    );
    expect(partnersView({ row: ACTIVE, connect: false, reviewing: true, entries: 2 })).toBe(
      "reviewing",
    );
  });

  it("does not treat another failed stage as a circle creation failure", () => {
    expect(
      partnersView({
        row: { status: "failed", failedStage: "messages" },
        connect: true,
        reviewing: false,
        entries: 1,
      }),
    ).toBe("choosing");
  });
});
