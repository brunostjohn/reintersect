import type { QueryResultType } from "@reintersect/database/zero";
import { cleanup, render, screen } from "@testing-library/svelte";
import { SvelteMap } from "svelte/reactivity";
import { afterEach, describe, expect, it, vi } from "vitest";
import MemberSearchInput from "./MemberSearchInput.svelte";

type OrgMember = QueryResultType<
  typeof import("@reintersect/zero").queries.orgs.orgMembers
>[number];
type StagedMember = {
  memberId: string;
  user: NonNullable<OrgMember["user"]>;
};

vi.mock("@reintersect/zero", () => ({ queries: { people: { person: vi.fn() } } }));
vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => ({ current: undefined }) }));

const user = (firstName: string, lastName: string) =>
  ({
    firstName,
    lastName,
    name: `${firstName} ${lastName}`,
    image: null,
  }) as NonNullable<OrgMember["user"]>;

const member = (id: string, profile: NonNullable<OrgMember["user"]>) =>
  ({ id, user: profile }) as OrgMember;

afterEach(cleanup);

describe("MemberSearchInput", () => {
  it("uses the current org-member row for staged badge names", async () => {
    const initialUser = user("Fabia", "Becaus");
    const staged = new SvelteMap<string, StagedMember>([
      ["member-1", { memberId: "member-1", user: initialUser }],
    ]);
    const view = render(MemberSearchInput, {
      selectedMembers: staged,
      search: "",
      orgMembers: [member("member-1", initialUser)],
      loading: false,
      filteredResults: [],
      matchingExistingMembers: [],
      onSelect: vi.fn(),
      onConfirm: vi.fn(),
    });

    expect(screen.getByText("Fabia Becaus")).toBeDefined();

    const updatedUser = user("Fabia", "St John");
    await view.rerender({ orgMembers: [member("member-1", updatedUser)] });

    expect(screen.getByText("Fabia St John")).toBeDefined();
    expect(screen.queryByText("Fabia Becaus")).toBeNull();
  });
});
