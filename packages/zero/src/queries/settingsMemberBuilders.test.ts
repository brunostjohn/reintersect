import { describe, expect, it } from "vitest";
import {
  getCircleMembersCountQuery,
  getCircleMembersPageQuery,
  getWorkspaceInvitesPageQuery,
  getWorkspaceMembersCountQuery,
  getWorkspaceMembersPageQuery,
  MEMBER_COUNT_LIMIT,
} from "#queries/index";

describe("settings member list builders", () => {
  it("builds workspace member pages in one canonical key order", () => {
    const query = getWorkspaceMembersPageQuery({
      start: null,
      limit: 50,
      dir: "backward",
      excludeSelf: true,
      role: "admins",
      search: "ana",
    });

    expect(JSON.stringify(query.args)).toBe(
      JSON.stringify({
        search: "ana",
        role: "admins",
        excludeSelf: true,
        dir: "backward",
        limit: 50,
        start: null,
      }),
    );
  });

  it("counts members through the capped page query", () => {
    expect(getWorkspaceMembersCountQuery("members").args).toEqual({
      role: "members",
      dir: "backward",
      limit: MEMBER_COUNT_LIMIT,
      start: null,
    });
    expect(JSON.stringify(getWorkspaceMembersCountQuery().args)).toBe(
      JSON.stringify(
        getWorkspaceMembersPageQuery({ dir: "backward", limit: MEMBER_COUNT_LIMIT, start: null })
          .args,
      ),
    );
    expect(JSON.stringify(getCircleMembersCountQuery({ circleSlug: "design" }).args)).toBe(
      JSON.stringify(
        getCircleMembersPageQuery({
          circleSlug: "design",
          dir: "backward",
          limit: MEMBER_COUNT_LIMIT,
          start: null,
        }).args,
      ),
    );
  });

  it("builds invite pages without empty filters", () => {
    expect(
      JSON.stringify(
        getWorkspaceInvitesPageQuery({ limit: 50, dir: "backward", start: null }).args,
      ),
    ).toBe(JSON.stringify({ dir: "backward", limit: 50, start: null }));
  });
});
