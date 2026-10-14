import { describe, expect, it } from "@effect/vitest";
import { createUlid } from "@reintersect/database/ulid";
import { homeSinceEvents } from "#queries/homeSince";

const SINCE = 1_760_000_000_000;

const OLD_PROMPT = createUlid(SINCE - 60_000);

const OLD_REPLY = createUlid(SINCE - 59_000);

const NEW_PROMPT = createUlid(SINCE + 1000);

const NEW_REPLY = createUlid(SINCE + 2000);

describe("homeSinceEvents", () => {
  it("keeps the newest change per conversation and drops what came before the visit", () => {
    const events = homeSinceEvents({
      since: SINCE,
      statusChanges: [
        {
          id: "change-new",
          postId: "post-1",
          toPhase: "decided",
          createdAt: SINCE + 3000,
          actorMember: { user: { firstName: "Ada" } },
          card: { titleText: "Rate limits" },
          team: { id: "c-1", name: "Backend" },
        },
        {
          id: "change-old",
          postId: "post-1",
          toPhase: "agreed",
          createdAt: SINCE + 2000,
          card: { titleText: "Rate limits" },
        },
        { id: "change-stale", postId: "post-2", toPhase: "doing", createdAt: SINCE - 500 },
      ],
      agentRuns: [
        {
          id: "chat-1",
          title: "Plan",
          hasError: true,
          conversationType: "claudeCode",
          lastRespondedAt: SINCE + 2500,
        },
      ],
    });

    expect(events).toMatchObject([
      { _tag: "decided", id: "change-new", actorName: "Ada", circleName: "Backend" },
      {
        _tag: "agentRun",
        id: "chat-1",
        outcome: "failed",
        outcomeLine: null,
        agentKind: "claudeCode",
      },
    ]);
    expect(events[0]).toMatchObject({ participantIds: [], messageCount: 0, messageIds: [] });
  });

  it("fills a status line's people and messages from what was said since the visit", () => {
    const [event] = homeSinceEvents({
      since: SINCE,
      agentRuns: [],
      statusChanges: [
        {
          id: "change-1",
          postId: "post-1",
          toPhase: "decided",
          createdAt: SINCE + 9000,
          actorMemberId: "kai",
          card: {
            titleText: "Rate limits",
            post: {
              comments: [
                { id: "m-3", createdAt: SINCE + 3000, author: { memberId: "theo" } },
                { id: "m-1", createdAt: SINCE + 1000, author: { memberId: "ada" } },
                { id: "m-2", createdAt: SINCE + 2000, author: { memberId: null } },
                { id: "m-0", createdAt: SINCE - 1000, author: { memberId: "old" } },
              ],
            },
          },
        },
      ],
    });

    expect(event).toMatchObject({
      participantIds: ["kai", "theo", "ada"],
      messageCount: 3,
      messageIds: ["m-1", "m-2", "m-3"],
      agentKind: null,
    });
  });

  it("fills an agent line from the chat's messages since the visit", () => {
    const [event] = homeSinceEvents({
      since: SINCE,
      statusChanges: [],
      agentRuns: [
        {
          id: "chat-1",
          memberId: "owner",
          hasError: false,
          conversationType: "codex",
          lastRespondedAt: SINCE + 5000,
          events: [
            { id: NEW_REPLY },
            { id: NEW_PROMPT, userMessage: { authorId: "theo" } },
            { id: OLD_REPLY },
            { id: OLD_PROMPT, userMessage: { authorId: "ada" } },
          ],
        },
      ],
    });

    expect(event).toMatchObject({
      agentKind: "codex",
      participantIds: ["theo"],
      messageCount: 2,
      messageIds: [NEW_PROMPT, NEW_REPLY],
    });
  });

  it("falls back to the last exchange and the owner when the run started before the visit", () => {
    const [event] = homeSinceEvents({
      since: SINCE,
      statusChanges: [],
      agentRuns: [
        {
          id: "chat-1",
          memberId: "owner",
          hasError: false,
          conversationType: "reintersect",
          lastRespondedAt: SINCE + 5000,
          events: [{ id: OLD_REPLY }, { id: createUlid(SINCE - 58_000) }],
        },
      ],
    });

    expect(event).toMatchObject({ participantIds: ["owner"], messageCount: 2 });
  });
});
