import { describe, expect, it } from "vitest";
import { AVATAR_STACK_VISIBLE_MAX, avatarStackView } from "./avatarStack.ts";

const people = (count: number) => Array.from({ length: count }, (_, index) => `person-${index}`);

describe("avatarStackView", () => {
  it("shows everyone when only one more would hide behind +1", () => {
    expect(avatarStackView(people(AVATAR_STACK_VISIBLE_MAX + 1))).toStrictEqual({
      visible: people(AVATAR_STACK_VISIBLE_MAX + 1),
      hidden: [],
    });
  });

  it("shows the first five and hides the rest behind +N", () => {
    const view = avatarStackView(people(9));

    expect(view.visible).toStrictEqual(people(5));
    expect(view.hidden).toStrictEqual(people(9).slice(5));
  });
});
