import type { RecapPerson } from "@reintersect/recap-svelte";
import { describe, expect, it } from "vitest";
import { quotableSpeakers } from "./recapQuote";

const person = (id: string, name: string): RecapPerson => ({
  id,
  name,
  kind: "member",
  memberId: `member-${id}`,
  image: null,
  imageSrcset: undefined,
  joined: true,
  handle: null,
});

const PEOPLE = [
  person("ada", "Ada Lovelace"),
  person("sam", "Sam Okafor"),
  person("priya", "Priya Shah"),
];

describe("quotableSpeakers", () => {
  it("keeps every speaker whose name this client can read", () => {
    expect([...quotableSpeakers(PEOPLE, []).keys()]).toEqual(["ada", "sam", "priya"]);
  });

  it("drops a member whose name this client cannot read", () => {
    const people = quotableSpeakers(PEOPLE, [{ id: "sam", kind: "member", member: undefined }]);

    expect([...people.keys()]).toEqual(["ada", "priya"]);
  });
});
