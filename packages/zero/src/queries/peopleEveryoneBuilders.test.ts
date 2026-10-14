import { describe, expect, it } from "vitest";
import {
  getInitialPeopleEveryoneQuery,
  getPeopleEveryonePageQuery,
  MEMBER_COUNT_LIMIT,
  PEOPLE_EVERYONE_PAGE_SIZE,
} from "#queries/index";

describe("people Everyone builders", () => {
  it("builds pages in one canonical key order", () => {
    const query = getPeopleEveryonePageQuery({
      start: { id: "m1", sortName: "ada" },
      limit: PEOPLE_EVERYONE_PAGE_SIZE,
      dir: "backward",
      search: "ada",
    });

    expect(JSON.stringify(query.args)).toBe(
      JSON.stringify({
        search: "ada",
        dir: "backward",
        limit: PEOPLE_EVERYONE_PAGE_SIZE,
        start: { id: "m1", sortName: "ada" },
      }),
    );
  });

  it("shares the list's first page, which doubles as the capped count", () => {
    expect(PEOPLE_EVERYONE_PAGE_SIZE).toBe(MEMBER_COUNT_LIMIT);
    expect(JSON.stringify(getInitialPeopleEveryoneQuery("ada").args)).toBe(
      JSON.stringify(
        getPeopleEveryonePageQuery({
          search: "ada",
          dir: "forward",
          limit: PEOPLE_EVERYONE_PAGE_SIZE,
          start: null,
        }).args,
      ),
    );
    expect(JSON.stringify(getInitialPeopleEveryoneQuery().args)).toBe(
      JSON.stringify({ dir: "forward", limit: PEOPLE_EVERYONE_PAGE_SIZE, start: null }),
    );
  });
});
