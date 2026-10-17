import { isCuid } from "@paralleldrive/cuid2";
import { CallSummarySchema } from "@reintersect/calls";
import { AGREEMENT_HOLD, STRONG_PROPOSAL_MIN } from "@reintersect/chat-structuring/status";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { isUlid } from "@reintersect/database/ulid";
import { Array, Duration, Either, HashSet, Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { DEFAULT_LOADTEST_OPTIONS, loadtestProfile } from "./loadtestProfile";
import { defaultProfile } from "./profile";
import { buildWorkspace } from "./workspace";

const NOW_MS = Date.UTC(2026, 9, 11, 14, 0, 0);

const workspace = buildWorkspace(defaultProfile(), NOW_MS);

const idsOf = (rows: ReadonlyArray<{ readonly id?: string }>) =>
  Array.map(rows, ({ id }) => id ?? "");

const unique = (ids: ReadonlyArray<string>) =>
  HashSet.size(HashSet.fromIterable(ids)) === ids.length;

const timeOf = (value: Date | string | null | undefined) => new Date(value ?? 0).getTime();

describe("buildWorkspace", () => {
  it("is deterministic for a profile and a clock", () => {
    const again = buildWorkspace(defaultProfile(), NOW_MS);

    expect(idsOf(again.comments)).toEqual(idsOf(workspace.comments));
    expect(again.cards).toEqual(workspace.cards);
  });

  it("writes several thousand circle chat messages over the history window", () => {
    expect(workspace.comments.length).toBeGreaterThan(2500);
    expect(workspace.comments.length).toBeLessThan(5000);
    expect(workspace.teams.length).toBe(11);
    expect(Array.every(workspace.comments, ({ createdAt }) => timeOf(createdAt) <= NOW_MS)).toBe(
      true,
    );
  });

  it("keeps every id unique and cuid-shaped where mutators read it", () => {
    for (const rows of [
      workspace.comments,
      workspace.posts,
      workspace.entries,
      workspace.events,
      workspace.activities,
      workspace.statusChanges,
      workspace.conversationMembers,
      workspace.reactions,
      workspace.uploads,
      workspace.directMessages,
    ]) {
      expect(unique(idsOf(rows))).toBe(true);
    }

    for (const rows of [
      workspace.people.users,
      workspace.people.members,
      workspace.teams,
      workspace.teamMembers,
      workspace.circleStatuses,
      workspace.posts,
      workspace.comments,
      workspace.uploads,
      workspace.statusChanges,
      workspace.reactions,
      workspace.proactive,
      workspace.decisionRuns,
      workspace.decisions,
      workspace.calls,
      workspace.directMessages,
      workspace.directConversations,
      Array.map(workspace.agentChats, ({ conversation }) => conversation),
    ]) {
      expect(Array.filter(idsOf(rows), (id) => !isCuid(id))).toEqual([]);
    }

    expect(Array.filter(idsOf(workspace.entries), (id) => !isUlid(id))).toEqual([]);
  });

  it("writes call summaries the recap schema accepts", () => {
    const decode = Schema.decodeUnknownEither(CallSummarySchema);

    expect(workspace.calls.length).toBeGreaterThan(0);

    for (const { summary } of workspace.calls) {
      expect(Either.isRight(decode(summary))).toBe(true);
    }
  });

  it("only references rows that exist", () => {
    const posts = HashSet.fromIterable(idsOf(workspace.posts));
    const comments = HashSet.fromIterable(idsOf(workspace.comments));
    const known = (ids: HashSet.HashSet<string>, id: string | null | undefined) =>
      id === null || id === undefined || HashSet.has(ids, id);

    expect(Array.every(workspace.comments, ({ postId }) => known(posts, postId))).toBe(true);
    expect(
      Array.every(workspace.comments, ({ replyToMessageId }) => known(comments, replyToMessageId)),
    ).toBe(true);
    expect(Array.every(workspace.entries, ({ messageId }) => known(comments, messageId))).toBe(
      true,
    );
    expect(Array.every(workspace.cards, ({ id }) => HashSet.has(posts, id))).toBe(true);
    expect(
      Array.every(workspace.cards, ({ agreedMessageId }) => known(comments, agreedMessageId)),
    ).toBe(true);
    expect(Array.every(workspace.events, ({ rootPostId }) => HashSet.has(posts, rootPostId))).toBe(
      true,
    );

    const teamMembers = HashSet.fromIterable(idsOf(workspace.teamMembers));

    expect(
      Array.every(workspace.reactions, ({ createdByTeamMemberId }) =>
        known(teamMembers, createdByTeamMemberId),
      ),
    ).toBe(true);
    expect(Array.every(workspace.feedEvents, ({ postId }) => known(posts, postId))).toBe(true);
    expect(Array.every(workspace.dismissals, ({ postId }) => HashSet.has(posts, postId))).toBe(
      true,
    );
  });

  it("writes one counts row per post and one state row per agent chat", () => {
    expect(idsOf(workspace.postCounts)).toEqual(idsOf(workspace.posts));
    expect(Array.map(workspace.agentChats, ({ state }) => state.id)).toEqual(
      Array.map(workspace.agentChats, ({ conversation }) => conversation.id),
    );
    expect(
      Array.every(
        workspace.postCounts,
        ({ id, eventCount }) =>
          eventCount ===
          Array.filter(workspace.events, ({ rootPostId }) => rootPostId === id).length,
      ),
    ).toBe(true);
  });

  it("writes one head per circle and one read state per membership", () => {
    expect(idsOf(workspace.teamHeads)).toEqual(idsOf(workspace.teams));
    expect(idsOf(workspace.teamMemberReadStates)).toEqual(idsOf(workspace.teamMembers));
    expect(
      Array.every(workspace.teamHeads, ({ id, createdAt }) =>
        Array.some(
          workspace.teams,
          (team) => team.id === id && timeOf(team.createdAt) === timeOf(createdAt),
        ),
      ),
    ).toBe(true);
  });

  it("files messages the way the structurer does", () => {
    const filings = HashSet.fromIterable(Array.map(workspace.comments, ({ filing }) => filing));

    expect(HashSet.has(filings, "machine")).toBe(true);
    expect(HashSet.has(filings, "explicit")).toBe(true);
    expect(HashSet.has(filings, "pending")).toBe(true);
    expect(HashSet.has(filings, "corrected")).toBe(true);
    expect(
      Array.some(
        workspace.comments,
        ({ filing, postId }) => filing === "machine" && postId === null,
      ),
    ).toBe(true);
    expect(
      Array.every(
        workspace.comments,
        ({ filing, postId }) => filing !== "pending" || postId === null,
      ),
    ).toBe(true);
  });

  it("ends each card on its last status change", () => {
    for (const card of workspace.cards) {
      const history = Array.filter(workspace.statusChanges, ({ postId }) => postId === card.id);

      expect(
        Array.match(history, {
          onEmpty: () => "discussing",
          onNonEmpty: (changes) => Array.lastNonEmpty(changes).toPhase,
        }),
      ).toBe(card.phase);
    }
  });

  it("covers every phase, Waiting on Bruno, and both Agreed bars", () => {
    const phases = HashSet.fromIterable(Array.map(workspace.cards, ({ phase }) => phase));

    for (const phase of ["discussing", "waiting", "agreed", "decided", "doing", "done", "quiet"]) {
      expect(HashSet.has(phases, phase)).toBe(true);
    }
    expect(
      Array.some(
        workspace.conversationMembers,
        ({ memberId, waitingOn }) => waitingOn && memberId === BRUNO_MEMBER_ID,
      ),
    ).toBe(true);

    const agreed = Array.filter(workspace.cards, ({ phase }) => phase === "agreed");

    expect(
      Array.some(
        agreed,
        ({ agreedProposalScore, agreedAt }) =>
          (agreedProposalScore ?? 0) >= STRONG_PROPOSAL_MIN &&
          timeOf(agreedAt) <= NOW_MS - Duration.toMillis(AGREEMENT_HOLD),
      ),
    ).toBe(true);
  });

  it("decides only cards that have a decision", () => {
    const decided = HashSet.fromIterable(
      Array.map(workspace.decisionLinks, ({ postId }) => postId),
    );

    for (const card of workspace.cards) {
      if (card.phase === "decided") expect(HashSet.has(decided, card.id)).toBe(true);
    }
    expect(workspace.decisions.length).toBeGreaterThanOrEqual(8);
    expect(workspace.calls.length).toBeGreaterThanOrEqual(3);
  });

  it("keeps machine conversations off the feed until a person replies in them", () => {
    const promoted = HashSet.fromIterable(
      Array.map(workspace.feedEvents, ({ postId }) => postId ?? ""),
    );

    for (const post of workspace.posts) {
      expect(post.fromChat).toBe(true);
      expect(post.authorId).toBe("reintersect");
      expect(HashSet.has(promoted, post.id)).toBe(post.promotedAt !== null);
    }
  });

  it("promotes on the first pane reply a person sends, the way the writer does", () => {
    const humanFiled = Array.filter(
      workspace.comments,
      ({ authorId, postId }) => authorId !== "reintersect" && postId !== null,
    );
    const paneReplies = Array.filter(humanFiled, ({ filing }) => filing === "explicit");
    const promotedPosts = Array.filter(workspace.posts, ({ promotedAt }) => promotedAt !== null);

    expect(paneReplies.length / humanFiled.length).toBeGreaterThan(0.07);
    expect(paneReplies.length / humanFiled.length).toBeLessThan(0.13);
    expect(promotedPosts.length).toBeGreaterThan(0);

    for (const post of promotedPosts) {
      const promoting = Array.findFirst(
        workspace.comments,
        ({ createdAt, authorId }) =>
          timeOf(createdAt) === timeOf(post.promotedAt) && authorId === post.promotedByMemberId,
      );
      const feed = Array.findFirst(workspace.feedEvents, ({ postId }) => postId === post.id);

      expect(Option.isSome(promoting)).toBe(true);
      expect(post.promotedByMemberId).not.toBe("reintersect");
      expect(Option.map(feed, ({ id, sortPath }) => id === sortPath)).toEqual(Option.some(true));
      expect(
        Option.exists(feed, ({ activitySortPath, id }) => (activitySortPath ?? "") >= id),
      ).toBe(true);
    }
    for (const reply of paneReplies) {
      const post = Array.findFirst(workspace.posts, ({ id }) => id === reply.postId);

      expect(
        Option.exists(post, ({ promotedAt }) => timeOf(promotedAt) <= timeOf(reply.createdAt)),
      ).toBe(true);
    }
  });

  it("dismisses the Agreed nudge on exactly one agreed card", () => {
    expect(workspace.dismissals.length).toBe(1);

    for (const dismissal of workspace.dismissals) {
      const card = Array.findFirst(workspace.cards, ({ id }) => id === dismissal.postId);

      expect(dismissal.nudge).toBe("agreed");
      expect(dismissal.memberId).toBe(BRUNO_MEMBER_ID);
      expect(Option.map(card, ({ phase }) => phase)).toEqual(Option.some("agreed"));
      expect(
        Option.exists(
          card,
          ({ agreedAt }) =>
            timeOf(dismissal.dismissedAt) >= timeOf(agreedAt) + Duration.toMillis(AGREEMENT_HOLD),
        ),
      ).toBe(true);
      expect(timeOf(dismissal.dismissedAt)).toBeLessThanOrEqual(NOW_MS);
    }
  });

  it("seeds DMs and agent chats at production shape", () => {
    expect(workspace.directMessages.length).toBeGreaterThan(80);
    expect(workspace.directConversations.length).toBe(28);
    expect(workspace.agentChats.length).toBeGreaterThanOrEqual(52);
    expect(
      Array.every(workspace.directMessages, ({ createdAt }) => timeOf(createdAt) <= NOW_MS),
    ).toBe(true);
  });
});

describe("loadtest profile", () => {
  it("builds the largest-org shape and scales with its flags", () => {
    const base = buildWorkspace(loadtestProfile(DEFAULT_LOADTEST_OPTIONS), NOW_MS);
    const doubled = loadtestProfile({ ...DEFAULT_LOADTEST_OPTIONS, scale: 2, circles: 30 });

    expect(base.teams.length).toBe(23);
    expect(base.people.members.length).toBe(16);
    expect(base.comments.length).toBeGreaterThan(6000);
    expect(doubled.circles.length).toBe(30);
    expect(
      Array.reduce(doubled.circles, 0, (sum, { picks }) => sum + picks.length),
    ).toBeGreaterThan(
      Array.reduce(
        loadtestProfile(DEFAULT_LOADTEST_OPTIONS).circles,
        0,
        (sum, { picks }) => sum + picks.length,
      ) * 2,
    );
  });
});
