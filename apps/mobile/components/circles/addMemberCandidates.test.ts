/// <reference types="jest" />

import { addMemberCandidates } from "./addMemberCandidates";

const ada = { id: "ada", user: { firstName: "Ada", lastName: "Lovelace", email: "ada@x.dev" } };
const alan = { id: "alan", user: { firstName: "Alan", lastName: "Turing", email: "alan@x.dev" } };
const grace = { id: "grace", user: { firstName: "Grace", lastName: "Hopper", email: "g@x.dev" } };
const ghost = { id: "ghost", user: null };

const NONE: ReadonlySet<string> = new Set();

describe("add member candidates", () => {
  it("keeps the server order when nothing matches exactly", () => {
    expect(
      addMemberCandidates({
        rows: [grace, ada, alan],
        search: "",
        myMemberId: undefined,
        excludedMemberIds: NONE,
      }),
    ).toEqual([grace, ada, alan]);
  });

  it("drops the viewer, excluded members and rows without a user", () => {
    expect(
      addMemberCandidates({
        rows: [grace, ada, ghost, alan],
        search: "",
        myMemberId: "ada",
        excludedMemberIds: new Set(["alan"]),
      }),
    ).toEqual([grace]);
  });

  it("lifts exact name and email matches above the rest without reordering them", () => {
    expect(
      addMemberCandidates({
        rows: [grace, alan, ada],
        search: "  Ada Lovelace ",
        myMemberId: undefined,
        excludedMemberIds: NONE,
      }),
    ).toEqual([ada, grace, alan]);
    expect(
      addMemberCandidates({
        rows: [grace, alan, ada],
        search: "ALAN@x.dev",
        myMemberId: undefined,
        excludedMemberIds: NONE,
      }),
    ).toEqual([alan, grace, ada]);
  });
});
