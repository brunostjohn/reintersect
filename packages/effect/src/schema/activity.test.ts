import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { activitySubjectKey, parseActivitySubjectKey } from "./activity";

describe("parseActivitySubjectKey", () => {
  it("reads back a key built by activitySubjectKey, keeping colons in the id", () => {
    expect(parseActivitySubjectKey(activitySubjectKey("conversation", "post-1"))).toEqual(
      Option.some({ kind: "conversation", id: "post-1" }),
    );
    expect(parseActivitySubjectKey("integration:linear:issue-1")).toEqual(
      Option.some({ kind: "integration", id: "linear:issue-1" }),
    );
  });

  it("rejects an unknown kind or a missing id", () => {
    expect(parseActivitySubjectKey("inbox:1")).toEqual(Option.none());
    expect(parseActivitySubjectKey("conversation:")).toEqual(Option.none());
    expect(parseActivitySubjectKey("conversation")).toEqual(Option.none());
  });
});
