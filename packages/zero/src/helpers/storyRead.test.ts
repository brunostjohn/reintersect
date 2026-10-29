import { describe, expect, it } from "@effect/vitest";
import {
  type StoryReader,
  type StoryReadSignals,
  storyChangedSinceMark,
  storyUnread,
  storyUnreadCount,
} from "#helpers/storyRead";

const MINUTE = 60_000;

const VIEWER = "member-viewer";

const OTHER = "member-other";

const at = (minute: number) => minute * MINUTE;

const reader = (joinedMinute = 0): StoryReader => ({
  memberId: VIEWER,
  joinedAt: at(joinedMinute),
});

const story = (signals: Partial<StoryReadSignals> = {}): StoryReadSignals => ({
  createdAt: at(10),
  readThroughAt: null,
  memberReads: undefined,
  revisions: [],
  phaseChanges: [],
  ...signals,
});

describe("storyUnread", () => {
  it("compares the latest of the newest revision and the phase changes someone else made", () => {
    const changes = story({
      memberReads: { readAt: at(28) },
      revisions: [{ at: at(20) }],
      phaseChanges: [
        { at: at(40), memberId: VIEWER },
        { at: at(30), memberId: null },
        { at: at(25), memberId: OTHER },
      ],
    });

    expect(storyUnread({ story: changes, reader: reader() })).toBe(true);
    expect(
      storyUnread({ story: { ...changes, memberReads: { readAt: at(30) } }, reader: reader() }),
    ).toBe(false);
  });

  it("has nothing new for a story with nothing written and only the viewer's own phase changes", () => {
    expect(
      storyUnread({
        story: story({ phaseChanges: [{ at: at(40), memberId: VIEWER }] }),
        reader: reader(),
      }),
    ).toBe(false);
  });

  it("goes by the viewer's last open even when they joined later", () => {
    expect(
      storyUnread({
        story: story({ memberReads: { readAt: at(5) }, revisions: [{ at: at(20) }] }),
        reader: reader(50),
      }),
    ).toBe(true);
  });

  it("counts a never-opened story once it changes after the viewer joined and it was created", () => {
    expect(storyUnread({ story: story({ revisions: [{ at: at(20) }] }), reader: reader() })).toBe(
      true,
    );
    expect(storyUnread({ story: story({ revisions: [{ at: at(20) }] }), reader: reader(30) })).toBe(
      false,
    );
    expect(storyUnread({ story: story({ revisions: [{ at: at(5) }] }), reader: reader() })).toBe(
      false,
    );
  });

  it("keeps a story seeded as read until something changes after its first write", () => {
    const seeded = story({ readThroughAt: at(12) });

    expect(
      storyUnread({ story: { ...seeded, revisions: [{ at: at(11) }] }, reader: reader() }),
    ).toBe(false);
    expect(
      storyUnread({ story: { ...seeded, revisions: [{ at: at(13) }] }, reader: reader() }),
    ).toBe(true);
  });

  it("clears on open and comes back with the next change", () => {
    const opened = story({ memberReads: { readAt: at(30) } });

    expect(
      storyUnread({ story: { ...opened, revisions: [{ at: at(20) }] }, reader: reader() }),
    ).toBe(false);
    expect(
      storyUnread({ story: { ...opened, revisions: [{ at: at(31) }] }, reader: reader() }),
    ).toBe(true);
    expect(
      storyUnread({
        story: { ...opened, phaseChanges: [{ at: at(35), memberId: null }] },
        reader: reader(),
      }),
    ).toBe(true);
  });

  it("never counts the viewer's own phase change", () => {
    expect(
      storyUnread({
        story: story({
          memberReads: { readAt: at(30) },
          phaseChanges: [{ at: at(40), memberId: VIEWER }],
        }),
        reader: reader(),
      }),
    ).toBe(false);
  });
});

describe("storyUnreadCount", () => {
  it("counts only the unread stories", () => {
    expect(
      storyUnreadCount({
        stories: [
          story({ revisions: [{ at: at(20) }] }),
          story({ memberReads: { readAt: at(30) }, revisions: [{ at: at(20) }] }),
          story({ phaseChanges: [{ at: at(25), memberId: OTHER }] }),
          story(),
        ],
        reader: reader(),
      }),
    ).toBe(2);
  });
});

describe("storyChangedSinceMark", () => {
  it("needs a new mark when there is none or a change came after it", () => {
    expect(storyChangedSinceMark(story(), VIEWER)).toBe(true);
    expect(
      storyChangedSinceMark(
        story({ memberReads: { readAt: at(30) }, revisions: [{ at: at(20) }] }),
        VIEWER,
      ),
    ).toBe(false);
    expect(
      storyChangedSinceMark(
        story({ memberReads: { readAt: at(30) }, revisions: [{ at: at(31) }] }),
        VIEWER,
      ),
    ).toBe(true);
  });
});
