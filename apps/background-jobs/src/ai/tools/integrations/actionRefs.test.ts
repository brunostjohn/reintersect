import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { ActionRefChoice, chooseActionRef } from "./actionRefs";

describe("chooseActionRef", () => {
  it("picks the only way the block offers an action when no args are given", () => {
    expect(chooseActionRef([{ ref: "a0", args: {} }], Option.none())).toEqual(
      ActionRefChoice.Chosen({ ref: "a0" }),
    );
  });

  it("matches args regardless of key order", () => {
    const refs = [
      { ref: "a0", args: { vote: "go", weight: 1 } },
      { ref: "a1", args: { vote: "no-go", weight: 1 } },
    ];

    expect(chooseActionRef(refs, Option.some({ weight: 1, vote: "no-go" }))).toEqual(
      ActionRefChoice.Chosen({ ref: "a1" }),
    );
  });

  it("asks for args when the block offers the action more than one way", () => {
    const refs = [
      { ref: "a0", args: { vote: "go" } },
      { ref: "a1", args: { vote: "no-go" } },
    ];

    expect(chooseActionRef(refs, Option.none())).toEqual(
      ActionRefChoice.Ambiguous({ offered: [{ vote: "go" }, { vote: "no-go" }] }),
    );
  });

  it("treats duplicate refs with the same args as one way", () => {
    const refs = [
      { ref: "a0", args: { vote: "go" } },
      { ref: "a3", args: { vote: "go" } },
    ];

    expect(chooseActionRef(refs, Option.none())).toEqual(ActionRefChoice.Chosen({ ref: "a0" }));
  });

  it("reports what is offered when nothing matches", () => {
    expect(
      chooseActionRef([{ ref: "a0", args: { vote: "go" } }], Option.some({ vote: "maybe" })),
    ).toEqual(ActionRefChoice.NotOffered({ offered: [{ vote: "go" }] }));
    expect(chooseActionRef([], Option.none())).toEqual(ActionRefChoice.NotOffered({ offered: [] }));
  });
});
