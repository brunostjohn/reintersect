import { describe, expect, it } from "vitest";
import { pickActivityLead } from "./activityTargets";

const unread = (distance: number) => ({ unread: true, distance });
const ambient = (distance: number) => ({ unread: false, distance });

describe("pickActivityLead", () => {
  it("shows nothing without offscreen activity", () => {
    expect(pickActivityLead({ current: null, above: undefined, below: undefined })).toBeNull();
  });

  it("shows the only direction with activity", () => {
    expect(pickActivityLead({ current: null, above: undefined, below: ambient(40) })).toBe("below");
    expect(pickActivityLead({ current: "below", above: unread(10), below: undefined })).toBe(
      "above",
    );
  });

  it("prefers unread over ambient, then the nearer row", () => {
    expect(pickActivityLead({ current: null, above: ambient(10), below: unread(300) })).toBe(
      "below",
    );
    expect(pickActivityLead({ current: null, above: unread(80), below: unread(20) })).toBe("below");
    expect(pickActivityLead({ current: null, above: ambient(20), below: ambient(20) })).toBe(
      "above",
    );
  });

  it("keeps the pill already showing while its activity is still offscreen", () => {
    expect(pickActivityLead({ current: "above", above: ambient(200), below: unread(5) })).toBe(
      "above",
    );
  });
});
