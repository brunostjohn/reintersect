import { m } from "@reintersect/copy/messages";
import { getLocale } from "@reintersect/copy/runtime";
import { describe, expect, it } from "vitest";

describe("copy catalog", () => {
  it("always resolves the base locale", () => {
    expect(getLocale()).toBe("en");
  });

  it("renders plain messages byte for byte", () => {
    expect(m.common_actions_save()).toBe("Save");
    expect(m.common_feedback_couldnt_share_link()).toBe("Couldn't share this link");
  });

  it("interpolates named inputs", () => {
    expect(m.common_a11y_actions_for({ name: "Ada" })).toBe("Actions for Ada");
  });

  it("selects ICU plural categories and keeps {count} unformatted", () => {
    expect(m.common_counts_messages({ count: 0 })).toBe("0 messages");
    expect(m.common_counts_messages({ count: 1 })).toBe("1 message");
    expect(m.common_counts_messages({ count: 2 })).toBe("2 messages");
    expect(m.common_counts_messages({ count: 1000 })).toBe("1000 messages");
  });
});
