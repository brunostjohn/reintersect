import type { HomeBriefSources } from "./activityBriefSources";
import { describe, expect, it } from "@effect/vitest";
import {
  HOME_BRIEF_MESSAGE_IDS_MAX,
  HOME_BRIEF_PARTICIPANTS_MAX,
  homeBriefMessageSourcesOf,
  homeBriefSourcesOf,
} from "./activityBriefSources";

const sources = (overrides: Partial<HomeBriefSources> & { at: number }) => ({
  participantIds: [],
  messageCount: 0,
  messageIds: [],
  agentKind: null,
  ...overrides,
});

describe("homeBriefMessageSourcesOf", () => {
  it("lists members most recent first and ids oldest first", () => {
    const written = homeBriefMessageSourcesOf({
      lead: [],
      total: 3,
      newestFirst: [
        { id: "m-3", memberId: "theo" },
        { id: "m-2", memberId: null },
        { id: "m-1", memberId: "ada" },
      ],
    });

    expect(written).toStrictEqual({
      participantIds: ["theo", "ada"],
      messageCount: 3,
      messageIds: ["m-1", "m-2", "m-3"],
    });
  });

  it("puts the lead first and caps people and ids while keeping the true count", () => {
    const newestFirst = Array.from({ length: 30 }, (_, index) => ({
      id: `m-${30 - index}`,
      memberId: `member-${index % 6}`,
    }));
    const written = homeBriefMessageSourcesOf({ lead: ["decider"], total: 64, newestFirst });

    expect(written.participantIds).toStrictEqual(["decider", "member-0", "member-1", "member-2"]);
    expect(written.participantIds).toHaveLength(HOME_BRIEF_PARTICIPANTS_MAX);
    expect(written.messageIds).toHaveLength(HOME_BRIEF_MESSAGE_IDS_MAX);
    expect(written.messageIds.at(-1)).toBe("m-30");
    expect(written.messageCount).toBe(64);
  });
});

describe("homeBriefSourcesOf", () => {
  it("merges several events: newest people first, counts summed, newest ids last", () => {
    const merged = homeBriefSourcesOf([
      sources({ at: 1, participantIds: ["ada"], messageCount: 2, messageIds: ["a-1", "a-2"] }),
      sources({ at: 5, participantIds: ["theo", "ada"], messageCount: 4, messageIds: ["b-1"] }),
    ]);

    expect(merged).toStrictEqual({
      participantIds: ["theo", "ada"],
      messageCount: 6,
      messageIds: ["a-1", "a-2", "b-1"],
      agentKind: null,
    });
  });

  it("names the agent only when every event is the same agent", () => {
    const codex = sources({ at: 1, agentKind: "codex" });
    const claude = sources({ at: 2, agentKind: "claudeCode" });

    expect(homeBriefSourcesOf([codex, codex]).agentKind).toBe("codex");
    expect(homeBriefSourcesOf([codex, claude]).agentKind).toBeNull();
    expect(homeBriefSourcesOf([codex, sources({ at: 3 })]).agentKind).toBeNull();
  });
});
