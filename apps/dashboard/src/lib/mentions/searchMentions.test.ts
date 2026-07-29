import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMentionSearch } from "./searchMentions";

const { multiSearch } = vi.hoisted(() => ({
  multiSearch: vi.fn(() => Promise.resolve({ hits: [] })),
}));

vi.mock("meilisearch", () => ({
  Meilisearch: vi.fn(function Meilisearch() {
    return { multiSearch };
  }),
}));

beforeEach(() => {
  multiSearch.mockClear();
});

describe("createMentionSearch", () => {
  it("excludes deactivated people from mention suggestions", async () => {
    const search = createMentionSearch({
      memberId: "member-1",
      meilisearchToken: "tenant-token",
    });

    await search("Ada", { types: ["person"] });

    expect(multiSearch).toHaveBeenCalledWith(
      {
        federation: { limit: 20 },
        queries: [
          {
            indexUid: "members",
            q: "Ada",
            filter: "deactivated = false",
          },
        ],
      },
      { signal: undefined },
    );
  });
});
