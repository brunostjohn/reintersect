import { describe, expect, it } from "@effect/vitest";
import { Either } from "effect";
import { pickDrivers } from "./drivers.ts";

const author = (memberId: string, messageCount: number) => ({ memberId, messageCount });

describe("pickDrivers", () => {
  it("takes at most 2 per side and 3 in all, dropping the least active", () => {
    const picked = pickDrivers({
      source: [author("ana", 9), author("ben", 4), author("cy", 3)],
      other: [author("dee", 7), author("eli", 1)],
    });

    expect(picked).toEqual(Either.right({ source: ["ana", "ben"], other: ["dee"] }));
  });

  it("keeps at least one driver per side when the other side is busier", () => {
    const picked = pickDrivers({
      source: [author("ana", 2)],
      other: [author("dee", 9), author("eli", 8), author("fay", 7)],
    });

    expect(picked).toEqual(Either.right({ source: ["ana"], other: ["dee", "eli"] }));
  });

  it("ignores people with no messages", () => {
    const picked = pickDrivers({
      source: [author("ana", 0), author("ben", 3)],
      other: [author("dee", 0), author("eli", 2)],
    });

    expect(picked).toEqual(Either.right({ source: ["ben"], other: ["eli"] }));
  });

  it("skips the pair when one person drives both sides", () => {
    const picked = pickDrivers({
      source: [author("ana", 5), author("ben", 3)],
      other: [author("ben", 6), author("dee", 2)],
    });

    expect(picked).toEqual(Either.left("same_driver"));
  });

  it("doesn't count someone outside a side's top 2 as driving it", () => {
    const picked = pickDrivers({
      source: [author("ana", 5), author("ben", 3), author("cy", 1)],
      other: [author("cy", 6), author("dee", 2)],
    });

    expect(picked).toEqual(Either.right({ source: ["ana", "ben"], other: ["cy"] }));
  });
});
