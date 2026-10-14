import { corpusById } from "@reintersect/chat-structuring/corpus";
import { goldLabels, scriptMessages } from "@reintersect/chat-structuring/script";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { castScript, nameRewriter } from "./cast";
import { castFor } from "./instances";
import { workspacePeople } from "./people";

const WAITING = Option.getOrThrow(corpusById("waiting-on-kai"));

describe("nameRewriter", () => {
  const rewrite = nameRewriter({ Kai: "Bruno", Ada: "Fabia" });

  it("rewrites whole names, mentions and possessives", () => {
    expect(rewrite("@Kai what are the limits? Kai's PR, ask Ada.")).toBe(
      "@Bruno what are the limits? Bruno's PR, ask Fabia.",
    );
  });

  it("leaves names inside other words alone", () => {
    expect(rewrite("Kaiju Adams Adapter")).toBe("Kaiju Adams Adapter");
  });

  it("is the identity when nothing is renamed", () => {
    expect(nameRewriter({ Kai: "Kai" })("@Kai")).toBe("@Kai");
  });
});

describe("castScript", () => {
  const cast = castFor({
    script: WAITING,
    pick: { scriptId: WAITING.id, cast: { kai: "bruno" } },
    people: workspacePeople(),
    rotation: 0,
    silent: [],
  });
  const casted = castScript(WAITING, cast);

  it("puts the seeded logins into corpus roles", () => {
    expect(cast.kai?.key).toBe("bruno");
    expect(
      Array.filter(Object.values(cast), ({ key }) => key === "fabia" || key === "austin").length,
    ).toBe(2);
    expect(new Set(Object.values(cast).map(({ memberId }) => memberId)).size).toBe(
      Object.keys(cast).length,
    );
  });

  it("keeps away and peeking logins out of the corpus roles", () => {
    const quiet = castFor({
      script: WAITING,
      pick: { scriptId: WAITING.id },
      people: workspacePeople(),
      rotation: 0,
      silent: ["bruno", "austin"],
    });

    expect(Array.map(Object.values(quiet), ({ key }) => key)).not.toContain("bruno");
    expect(Array.map(Object.values(quiet), ({ key }) => key)).not.toContain("austin");
    expect(Array.map(Object.values(quiet), ({ key }) => key)).toContain("fabia");
  });

  it("keeps gold labels and ids while rewriting the text", () => {
    expect(goldLabels(casted)).toEqual(goldLabels(WAITING));
    expect(Array.map(scriptMessages(casted), ({ id }) => id)).toEqual(
      Array.map(scriptMessages(WAITING), ({ id }) => id),
    );
    expect(Array.some(scriptMessages(casted), ({ text }) => text.includes("@Bruno"))).toBe(true);
    expect(Array.some(scriptMessages(casted), ({ text }) => text.includes("@Kai"))).toBe(false);
    expect(
      Array.some(casted.expectations.status, ({ line }) => line?.includes("Bruno") === true),
    ).toBe(true);
  });
});
