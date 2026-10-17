/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { RecentTarget } from "@/components/search/recentTargets";
import type { SearchListItem } from "@/components/search/types";
import type { SearchSections } from "@/lib/meilisearch/types";
import { m } from "@reintersect/copy/messages";
import {
  fileEntries,
  PEOPLE_PREVIEW,
  recentItems,
  searchBodyItems,
  searchResultItems,
} from "./searchItems";

const emptySections = (): SearchSections => ({
  circles: [],
  comments: [],
  members: [],
  posts: [],
  decisions: [],
  assets: [],
  assetParts: [],
  links: [],
  agentConversations: [],
  calls: [],
  importedMessages: [],
});

const sectionsWith = (partial: Record<string, unknown>) =>
  ({ ...emptySections(), ...partial }) as unknown as SearchSections;

const keysOf = (items: ReadonlyArray<SearchListItem>) => items.map((item) => item.key);

const headersOf = (items: ReadonlyArray<SearchListItem>) =>
  items.flatMap((item) => (item.kind === "sectionHeader" ? [item.title] : []));

const resultItems = (sections: SearchSections, expandedPeople: string | null = null) =>
  searchResultItems({ sections, expandedPeople, agentChatsTitle: "Agents" });

describe("searchResultItems", () => {
  it("keeps the section order and heads only sections with rows", () => {
    const items = resultItems(
      sectionsWith({
        agentConversations: [{ id: "chat" }],
        links: [{ id: "link" }],
        decisions: [{ id: "decision" }],
        posts: [{ id: "post" }],
        circles: [{ id: "circle" }],
      }),
    );

    expect(headersOf(items)).toEqual([
      m.common_labels_circles(),
      m.palette_category_conversations(),
      m.palette_category_decisions(),
      m.palette_category_links(),
      "Agents",
    ]);
    expect(keysOf(items)).toEqual([
      "circles:header",
      "circles:circle",
      "posts:header",
      "posts:post",
      "decisions:header",
      "decisions:decision",
      "links:header",
      "links:link",
      "agentChats:header",
      "agentChats:chat",
    ]);
  });

  it("returns nothing when every section is empty", () => {
    expect(resultItems(emptySections())).toEqual([]);
  });

  it("leaves out replies the index could not join to a conversation and circle", () => {
    const items = resultItems(
      sectionsWith({
        comments: [
          { id: "joined", circle: { name: "Circle" }, post: { id: "post" } },
          { id: "loose", circle: {}, post: {} },
        ],
      }),
    );

    expect(keysOf(items)).toEqual(["replies:header", "replies:joined"]);
  });

  it("splits imported messages into one section per provider", () => {
    const items = resultItems(
      sectionsWith({
        importedMessages: [
          { id: "d1", provider: "discord" },
          { id: "s1", provider: "slack" },
        ],
      }),
    );

    expect(headersOf(items)).toEqual([
      m.chat_archive_entry_title({ provider: "slack" }),
      m.chat_archive_entry_title({ provider: "discord" }),
    ]);
    expect(keysOf(items)).toEqual([
      "imported-slack:header",
      "imported-slack:s1",
      "imported-discord:header",
      "imported-discord:d1",
    ]);
  });

  describe("people", () => {
    const member = (id: string, name: string, wholeName = false) => ({
      id,
      name,
      _matchesPosition: { name: [{ start: 0, length: wholeName ? name.length : 2 }] },
    });
    const many = [
      member("m3", "Test User 3"),
      member("m10", "Test User 10"),
      member("m1", "Test User 1"),
      member("m2", "Test User 2"),
      member("mt", "Test", true),
      member("m12", "Test User 12"),
    ];

    const personIds = (items: ReadonlyArray<SearchListItem>) =>
      items.flatMap((item) => (item.kind === "person" ? [item.hit.id] : []));

    it("puts whole-name matches first, sorts naturally and folds a long list", () => {
      const items = resultItems(sectionsWith({ members: many }));
      const header = items.find((item) => item.kind === "sectionHeader");

      expect(personIds(items)).toEqual(["mt", "m1", "m2", "m3"]);
      expect(personIds(items)).toHaveLength(PEOPLE_PREVIEW);
      expect(header?.kind === "sectionHeader" ? header.showAllPeople : undefined).toEqual({
        count: 6,
        signature: "mt,m1,m2,m3,m10,m12",
      });
    });

    it("shows everyone once that exact list was expanded", () => {
      const items = resultItems(sectionsWith({ members: many }), "mt,m1,m2,m3,m10,m12");
      const header = items.find((item) => item.kind === "sectionHeader");

      expect(personIds(items)).toEqual(["mt", "m1", "m2", "m3", "m10", "m12"]);
      expect(header?.kind === "sectionHeader" ? header.showAllPeople : "none").toBeUndefined();
    });

    it("folds again when the matches change", () => {
      const items = resultItems(sectionsWith({ members: many }), "m1,m2");

      expect(personIds(items)).toHaveLength(PEOPLE_PREVIEW);
    });

    it("never folds a list only one longer than the preview", () => {
      const items = resultItems(sectionsWith({ members: many.slice(0, PEOPLE_PREVIEW + 1) }));

      expect(personIds(items)).toHaveLength(PEOPLE_PREVIEW + 1);
    });
  });
});

describe("fileEntries", () => {
  it("joins an asset with its first matched part and keeps the first part of part-only files", () => {
    const entries = fileEntries(
      sectionsWith({
        assets: [{ id: "file-a" }],
        assetParts: [
          { id: "a-1", fileUploadId: "file-a" },
          { id: "b-1", fileUploadId: "file-b" },
          { id: "b-2", fileUploadId: "file-b" },
        ],
      }),
    );

    expect(entries.map(({ id, asset, part }) => [id, asset?.id, part?.id])).toEqual([
      ["file-a", "file-a", "a-1"],
      ["file-b", undefined, "b-1"],
    ]);
  });
});

describe("recentItems", () => {
  const target: RecentTarget = { title: "Circle", visual: { kind: "decision" }, open: jest.fn() };

  it("lists recents then the quick actions", () => {
    expect(keysOf(recentItems({ targets: [{ key: "c1", target }], agents: false }))).toEqual([
      "recents:top",
      "recent:c1",
      "action:home",
      "action:drafts",
      "action:newConversation",
    ]);
  });

  it("adds the new agent chat action when agents are on", () => {
    expect(keysOf(recentItems({ targets: [], agents: true })).at(-1)).toBe("action:newAgentChat");
  });
});

describe("searchBodyItems", () => {
  const recents = recentItems({ targets: [], agents: false });
  const results = resultItems(sectionsWith({ circles: [{ id: "circle" }] }));
  const body = (options: Partial<Parameters<typeof searchBodyItems>[0]>) =>
    searchBodyItems({
      searching: true,
      failed: false,
      hitCount: 1,
      recents,
      results,
      ...options,
    });

  it("shows recents while nothing is typed", () => {
    expect(body({ searching: false, failed: true })).toBe(recents);
  });

  it("shows the error before anything else while searching", () => {
    expect(keysOf(body({ failed: true }))).toEqual(["error"]);
  });

  it("shows nothing until the first results arrive", () => {
    expect(body({ hitCount: undefined })).toEqual([]);
  });

  it("shows the no-matches line for an empty result", () => {
    expect(keysOf(body({ hitCount: 0 }))).toEqual(["noMatches"]);
  });

  it("shows the result sections otherwise", () => {
    expect(body({})).toBe(results);
  });
});
