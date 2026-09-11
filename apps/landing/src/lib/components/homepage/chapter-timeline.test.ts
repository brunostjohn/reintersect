import type { ChapterFrame, ChapterId } from "./types";
import { describe, expect, it } from "vitest";
import {
  AGENT_OPENING,
  AGENT_RESPONSE,
  AGENT_RESULT,
} from "$lib/components/homepage/product/agent-fixtures";
import { messageStreamDuration } from "$lib/components/homepage/product/message-stream";
import { PERMALINK_RING_MS } from "$lib/components/homepage/product/permalink-ring";
import {
  AGENT_MESSAGE_REVEAL_MS,
  DECISION_REVEAL_MS,
  getChapterDuration,
  getChapterFrame,
  HERO_STATE,
  RELATED_REVEAL_MS,
  SOURCE_STATE,
} from "./chapter-timeline";
import {
  BUILD_TIMELINE,
  DECIDE_TIMELINE,
  DISCUSS_TIMELINE,
  REMEMBER_TIMELINE,
  TIMELINES,
} from "./chapter-timeline-cues";
import {
  DECISION_RETURN_LEAD_MS,
  NEW_REPLY_BADGE_EXIT_MS,
  UPDATED_NOTE_SETTLE_MS,
} from "./chapter-timeline-remember";
import {
  AGENT_STATUS_REVEAL_MS,
  CAMERA_TRAVEL_MS,
  CURSOR_APPROACH_MS,
  CURSOR_FADE_MS,
  DECISION_ACTIONS_REVEAL_MS,
  FOCUS_ENTER_MS,
  FOCUS_EXIT_MS,
  PANE_TRAVEL_MS,
} from "./chapter-timeline-shared";

const CHAPTERS: readonly ChapterId[] = ["discuss", "decide", "remember", "build"];

const CURSOR_CUES: Readonly<Record<ChapterId, readonly string[]>> = {
  discuss: ["sourceOpen", "composeReturn", "post"],
  decide: ["resolve"],
  remember: ["context", "cite", "sourceOpen", "sourceReturn", "menu", "updating"],
  build: ["execute", "agentOpen", "githubCredit", "return"],
};

const frame = (chapter: ChapterId, elapsedMs: number) => getChapterFrame({ chapter, elapsedMs });

const sampleChapter = (chapter: ChapterId, count = 400) => {
  const duration = getChapterDuration(chapter);

  return Array.from({ length: count }, (_, index) =>
    frame(chapter, (duration * index) / (count - 1)),
  );
};

const at = (chapter: ChapterId, elapsedMs: number): ChapterFrame => frame(chapter, elapsedMs);

const cueAt = (timeline: typeof DISCUSS_TIMELINE, id: string) => timeline.cues[id].at;
const cueDuration = (timeline: typeof DISCUSS_TIMELINE, id: string) => timeline.cues[id].duration;

describe("chapter timeline", () => {
  it("keeps every chapter finite, bounded, and independent of global progress", () => {
    for (const chapter of CHAPTERS) {
      const duration = getChapterDuration(chapter);
      const states = sampleChapter(chapter);

      expect(duration).toBeGreaterThan(7000);
      expect(states.every(({ state }) => state.elapsedMs >= 0)).toBe(true);
      expect(
        states.every(({ state }) =>
          [
            state.relatedProgress,
            ...state.replyReveals,
            state.decisionProgress,
            state.contextProgress,
            state.updateProgress,
            state.agentCardProgress,
            state.statusProgress,
            ...Object.values(state.layers),
            ...Object.values(state.agentReveals),
          ].every((value) => Number.isFinite(value) && value >= 0 && value <= 1),
        ),
      ).toBe(true);
      expect(states.every(({ cursor }) => Number.isFinite(cursor.travel))).toBe(true);
      expect(
        states.every(({ state }) =>
          [state.pane.from, state.pane.target].every((target) => target.length > 0),
        ),
      ).toBe(true);
      expect(states.every(({ state }) => state.pane.travel >= 0 && state.pane.travel <= 1)).toBe(
        true,
      );
    }
  });

  it("keeps every chapter at the document-top anchor through the overview lead-in", () => {
    const anchored = {
      from: "document-top",
      target: "document-top",
      position: 0,
      travel: 0,
    };

    for (const chapter of CHAPTERS) {
      expect(at(chapter, 0).state.pane).toMatchObject(anchored);
    }

    expect(at("discuss", cueAt(DISCUSS_TIMELINE, "relatedOpen") - 1).state.pane).toMatchObject(
      anchored,
    );
  });

  it("starts every cursor approach after the previous frame is readable", () => {
    for (const chapter of CHAPTERS) {
      const cues = Object.values(TIMELINES[chapter].cues);
      const approaches = CURSOR_CUES[chapter]
        .map((id) => cues.findIndex((entry) => entry.id === id))
        .filter((index) => index > 0 && cues[index - 1].readHoldMs > 0);

      for (const index of approaches) {
        expect(cues[index].at - CURSOR_APPROACH_MS).toBeGreaterThanOrEqual(cues[index - 1].readAt);
      }
    }
  });

  it("moves Discuss through composition, source, composition, and conversation", () => {
    const sourceStart = cueAt(DISCUSS_TIMELINE, "sourceOpen");
    const sourceEnd = sourceStart + cueDuration(DISCUSS_TIMELINE, "sourceOpen");
    const composeReturnStart = cueAt(DISCUSS_TIMELINE, "composeReturn");
    const composeReturnEnd = composeReturnStart + cueDuration(DISCUSS_TIMELINE, "composeReturn");
    const postStart = cueAt(DISCUSS_TIMELINE, "post");
    const crossfade = at("discuss", composeReturnStart + RELATED_REVEAL_MS / 2).state.layers;

    expect(at("discuss", 0).state.layers).toMatchObject({ compose: 1, source: 0, conversation: 0 });
    expect(at("discuss", sourceStart + RELATED_REVEAL_MS / 2).state.layers.source).toBeGreaterThan(
      0,
    );
    expect(at("discuss", sourceEnd).state.view).toBe("source");
    expect(crossfade.compose).toBeGreaterThan(0);
    expect(crossfade.source).toBeGreaterThan(0);
    expect(crossfade.source + crossfade.compose).toBeCloseTo(1);
    expect(at("discuss", composeReturnEnd).state.view).toBe("compose");
    expect(at("discuss", postStart + AGENT_MESSAGE_REVEAL_MS / 2).state.view).toBe("conversation");
    expect(at("discuss", postStart + AGENT_MESSAGE_REVEAL_MS / 2).state.pane.target).toBe(
      "conversation-title",
    );
    expect(at("discuss", getChapterDuration("discuss")).state).toMatchObject({
      view: "conversation",
      relatedProgress: 0,
      replyCount: 4,
      replyReveals: [1, 1, 1, 0],
    });
  });

  it("uses exact native reveal intervals and holds each Discuss reply", () => {
    const replyStarts = ["reply1", "reply2", "reply3", "reply4"].map((id) =>
      cueAt(DISCUSS_TIMELINE, id),
    );
    const replyDurations = ["reply1", "reply2", "reply3", "reply4"].map((id) =>
      cueDuration(DISCUSS_TIMELINE, id),
    );
    const revealProgress = (chapterFrame: ChapterFrame, index: number) =>
      [
        chapterFrame.state.replyReveals[0],
        chapterFrame.state.subreplyProgress,
        chapterFrame.state.replyReveals[1],
        chapterFrame.state.replyReveals[2],
      ][index];

    for (const [index, start] of replyStarts.entries()) {
      const progress = revealProgress(at("discuss", start + replyDurations[index] / 2), index);
      expect(progress).toBeGreaterThan(0);
      expect(progress).toBeLessThan(1);
      expect(revealProgress(at("discuss", start + replyDurations[index]), index)).toBe(1);
    }
  });

  it("settles the typing indicator before the first Discuss reply arrives", () => {
    const reply1Start = cueAt(DISCUSS_TIMELINE, "reply1");

    expect(at("discuss", reply1Start - CURSOR_FADE_MS).state.typingProgress).toBeCloseTo(1);
    expect(at("discuss", reply1Start).state.typingProgress).toBe(0);
  });

  it("restarts the native counter entrance for each arriving reply", () => {
    expect(at("discuss", 0).state.replyCountProgress).toBe(1);

    for (const id of ["reply1", "reply2", "reply3", "reply4"]) {
      const start = cueAt(DISCUSS_TIMELINE, id);

      expect(at("discuss", start).state.replyCountProgress).toBe(0);
      expect(at("discuss", start + 50).state.replyCountProgress).toBeCloseTo(0.5);
      expect(at("discuss", start + 100).state.replyCountProgress).toBeCloseTo(1);
    }
  });

  it("records settled focus boundaries and approved read holds", () => {
    expect(
      ["overview", "relatedOpen", "sourceOpen", "composeReturn", "post"].map(
        (id) => DISCUSS_TIMELINE.cues[id].readHoldMs,
      ),
    ).toEqual([1800, 1600, 2400, 1000, 800]);
    expect(
      ["reply1", "reply2", "reply3", "reply4"].map((id) => DISCUSS_TIMELINE.cues[id].readHoldMs),
    ).toEqual([2800, 2500, 2700, 2700]);

    const source = DISCUSS_TIMELINE.cues.sourceOpen;
    expect(source.frameAt).toBe(source.at + Math.max(source.duration, PANE_TRAVEL_MS));
    expect(source.readAt).toBe(source.frameAt + CAMERA_TRAVEL_MS + FOCUS_ENTER_MS);
    expect(source.readUntil).toBe(source.readAt + source.readHoldMs);
    expect(source.focusTarget).toBe("source-quote");
    expect(at("discuss", source.readAt).state.pane.target).toBe("source-quote");
    expect(source.readUntil + FOCUS_EXIT_MS).toBe(DISCUSS_TIMELINE.cues.composeReturn.at);

    const { post } = DISCUSS_TIMELINE.cues;
    expect(post.focusTarget).toBeNull();
    expect(post.readAt).toBe(post.frameAt);

    expect(
      ["resolve", "gathering", "extracting", "composing"].map(
        (id) => DECIDE_TIMELINE.cues[id].duration,
      ),
    ).toEqual([240, 700, 600, 700]);
    expect(DECIDE_TIMELINE.cues.published.readHoldMs).toBe(4000);
    const publishedAt = DECIDE_TIMELINE.cues.published.at;
    expect(at("decide", publishedAt + DECISION_REVEAL_MS).state.actionsProgress).toBe(0);
    expect(
      at("decide", publishedAt + DECISION_REVEAL_MS + DECISION_ACTIONS_REVEAL_MS + 1).state
        .actionsProgress,
    ).toBe(1);
    expect(at("decide", DECIDE_TIMELINE.cues.published.readAt).state.actionsProgress).toBe(1);
    const resolveAt = DECIDE_TIMELINE.cues.resolve.at;
    expect(at("decide", resolveAt).state.pendingEntranceProgress).toBe(0);
    expect(
      at("decide", resolveAt + DECIDE_TIMELINE.cues.resolve.duration / 2).state
        .pendingEntranceProgress,
    ).toBeGreaterThan(0);
    expect(
      at("decide", resolveAt + DECIDE_TIMELINE.cues.resolve.duration).state.pendingEntranceProgress,
    ).toBe(1);

    const remember = REMEMBER_TIMELINE;
    expect(at("remember", remember.cues.context.readAt).state.pane.target).toBe("context-claim");
    expect(at("remember", remember.cues.cite.readAt).state.focus.target).toBe("citation-popover");
    expect(at("remember", remember.cues.sourceOpen.readAt).state.pane.target).toBe("source-quote");
    expect(at("remember", remember.cues.sourceReturn.readAt).state.pane.target).toBe(
      "context-claim",
    );
    expect(
      ["context", "cite", "sourceOpen", "sourceReturn", "clarification", "menu"].map(
        (id) => remember.cues[id].readHoldMs,
      ),
    ).toEqual([2600, 2300, 2400, 500, 2700, 500]);
    expect(remember.cues.updating.duration).toBe(500);
    expect(remember.cues.updateChecks.duration).toBe(400);
    expect(remember.cues.updateCompose.duration).toBe(500);
    expect(remember.cues.newDecision.readHoldMs).toBe(2600);
    expect(at("remember", remember.cues.newDecision.readAt).state.pane.target).toBe(
      "updated-clause",
    );
    const citeAt = remember.cues.cite.at;
    const citeFrame = at("remember", citeAt + 100);
    expect(citeFrame.cursor).toMatchObject({ trackTarget: true, press: 0 });

    expect(BUILD_TIMELINE.cues.execute.readHoldMs).toBe(500);
    expect(BUILD_TIMELINE.cues.agentReading.readHoldMs).toBe(600);
    expect(BUILD_TIMELINE.cues.assistant.readHoldMs).toBe(500);
    expect(BUILD_TIMELINE.cues.file.readHoldMs).toBe(600);
    expect(BUILD_TIMELINE.cues.leo.readHoldMs).toBe(1400);
    expect(BUILD_TIMELINE.cues.sam.readHoldMs).toBe(1300);
    expect(BUILD_TIMELINE.cues.reaction.readHoldMs).toBe(300);
    expect(BUILD_TIMELINE.cues.reaction.beat).toBe(false);
    expect(BUILD_TIMELINE.cues.response.readHoldMs).toBe(1100);
    expect(BUILD_TIMELINE.cues.terminal.readHoldMs).toBe(700);
    expect(BUILD_TIMELINE.cues.result.readHoldMs).toBe(1000);
    expect(BUILD_TIMELINE.cues.download.readHoldMs).toBe(600);
    expect(BUILD_TIMELINE.cues.pullRequest.readHoldMs).toBe(500);
    expect(BUILD_TIMELINE.cues.pullRequest.focusTarget).toBe("pull-request");
    expect(BUILD_TIMELINE.cues.githubOpen).toBeUndefined();
    expect(BUILD_TIMELINE.cues.githubCredit.at).toBe(BUILD_TIMELINE.cues.pullRequest.readUntil);
    expect(BUILD_TIMELINE.cues.githubCredit.readHoldMs).toBe(4000);
    expect(BUILD_TIMELINE.cues.return.readHoldMs).toBe(1000);
  });

  it("waits for streamed copy and gives action cursors time to approach", () => {
    expect(BUILD_TIMELINE.cues.assistant.readAt).toBeGreaterThanOrEqual(
      BUILD_TIMELINE.cues.assistant.at + messageStreamDuration(AGENT_OPENING),
    );
    expect(BUILD_TIMELINE.cues.response.readAt).toBeGreaterThanOrEqual(
      BUILD_TIMELINE.cues.response.at + messageStreamDuration(AGENT_RESPONSE),
    );
    expect(BUILD_TIMELINE.cues.result.readAt).toBeGreaterThanOrEqual(
      BUILD_TIMELINE.cues.result.at + messageStreamDuration(AGENT_RESULT),
    );

    expect(DECIDE_TIMELINE.cues.resolve.at).toBe(DECIDE_TIMELINE.cues.overview.readUntil);
    expect(DISCUSS_TIMELINE.cues.sourceOpen.at).toBe(DISCUSS_TIMELINE.cues.relatedOpen.readUntil);
    expect(REMEMBER_TIMELINE.cues.context.at).toBe(REMEMBER_TIMELINE.cues.overview.readUntil);
    expect(BUILD_TIMELINE.cues.execute.at).toBe(BUILD_TIMELINE.cues.overview.readUntil);
  });

  it("resolves directly through gathering, extracting, composing, and published", () => {
    const resolveEnd = cueAt(DECIDE_TIMELINE, "resolve") + cueDuration(DECIDE_TIMELINE, "resolve");
    const gatheringStart = cueAt(DECIDE_TIMELINE, "gathering");
    const extractingStart = cueAt(DECIDE_TIMELINE, "extracting");
    const composingStart = cueAt(DECIDE_TIMELINE, "composing");
    const publishedStart = cueAt(DECIDE_TIMELINE, "published");
    const phases = sampleChapter("decide")
      .map(({ state }) => state.decisionPhase)
      .filter((phase, index, all) => index === 0 || phase !== all[index - 1]);

    expect(phases).toEqual(["none", "gathering", "extracting", "composing", "published"]);
    expect(at("decide", 0).state.decisionInsertionProgress).toBe(0);
    expect(at("decide", resolveEnd).state.decisionInsertionProgress).toBeLessThan(1);
    expect(
      at("decide", publishedStart + cueDuration(DECIDE_TIMELINE, "published")).state
        .decisionInsertionProgress,
    ).toBe(1);
    expect(at("decide", resolveEnd - 1).state.pane).toMatchObject({
      from: "resolve",
      target: "decision",
      travel: 0,
    });
    expect(at("decide", resolveEnd + 1).state.decisionPhase).toBe("gathering");
    expect(at("decide", gatheringStart).state.decisionPhase).toBe("gathering");
    expect(at("decide", extractingStart).state.decisionPhase).toBe("extracting");
    expect(at("decide", composingStart).state.decisionPhase).toBe("composing");
    expect(at("decide", publishedStart + DECISION_REVEAL_MS + 1).state).toMatchObject({
      decision: true,
      decisionProgress: 1,
      pane: { target: "decision", travel: 1 },
    });
  });

  it("keeps a visible published decision through Remember and Build", () => {
    for (const chapter of ["remember", "build"] as const) {
      const states = sampleChapter(chapter);
      expect(states.every(({ state }) => state.decision)).toBe(true);
      expect(states.every(({ state }) => state.decisionInsertionProgress === 1)).toBe(true);
      expect(states.every(({ state }) => state.decisionProgress === 1)).toBe(true);
    }
  });

  it("gives build status labels fresh word transitions and pans GitHub credit", () => {
    const readingAt = cueAt(BUILD_TIMELINE, "agentReading");
    const creditAt = cueAt(BUILD_TIMELINE, "githubCredit");
    const returnAt = cueAt(BUILD_TIMELINE, "return");

    expect(BUILD_TIMELINE.cues.agentChecking).toBeUndefined();
    expect(
      at("build", readingAt + AGENT_STATUS_REVEAL_MS / 2).state.statusProgress,
    ).toBeGreaterThan(0);
    expect(at("build", readingAt + AGENT_STATUS_REVEAL_MS).state.statusProgress).toBe(1);
    expect(at("build", creditAt + 1).state.pane.target).toBe("github-credit");
    expect(at("build", creditAt - 1).state.layers.github).toBe(0);
    expect(sampleChapter("build", 2000).map(({ state }) => state.focus.target)).not.toContain(
      "github-overview",
    );
    expect(at("build", returnAt - 1).state.view).toBe("github");
    expect(at("build", returnAt + 1).state.pane.target).toBe("agent-card");
    expect(at("build", returnAt + 1).state.pane.travel).toBe(1);
    expect(at("build", returnAt + PANE_TRAVEL_MS / 2).state.pane.travel).toBe(1);
  });

  it("starts the update run from the Decision menu and lands a fresh permalink ring", () => {
    const { cues, duration } = REMEMBER_TIMELINE;
    const states = sampleChapter("remember", 2000);

    expect(cues.updateOpen).toBeUndefined();
    expect(cues.updateClose).toBeUndefined();
    expect(cues.updating.at).toBe(cues.menu.readUntil);
    expect(DECISION_RETURN_LEAD_MS).toBe(PANE_TRAVEL_MS + CAMERA_TRAVEL_MS);
    expect(at("remember", cues.menu.at - DECISION_RETURN_LEAD_MS - 1).state.pane.target).toBe(
      "reply-clarification",
    );
    expect(at("remember", cues.menu.at - DECISION_RETURN_LEAD_MS + 1).state.pane).toMatchObject({
      target: "decision-menu",
    });
    expect(at("remember", cues.menu.at).state.pane).toMatchObject({
      target: "decision-menu",
      travel: 1,
    });
    expect(at("remember", cues.menu.at).state.decisionMenuProgress).toBe(0);
    expect(at("remember", cues.updating.at + 1).state.decisionPhase).toBe("updating");
    expect(at("remember", cues.updating.at + CURSOR_FADE_MS).state.decisionMenuProgress).toBe(0);
    expect(duration).toBeGreaterThanOrEqual(cues.newDecision.at + PERMALINK_RING_MS);
    expect(at("remember", cues.newDecision.at + 400).state.updatedRingAlpha).toBeCloseTo(1);
    expect(at("remember", cues.newDecision.at + 400).state.updatedNoteSurface).toBe(1);
    expect(
      at("remember", cues.newDecision.at + PERMALINK_RING_MS - UPDATED_NOTE_SETTLE_MS).state
        .updatedNoteSurface,
    ).toBe(1);
    expect(states.at(-1)?.state).toMatchObject({
      updatedDecisionProgress: 1,
      updatedRingAlpha: 0,
      updatedNoteSurface: 0,
    });
    expect(sampleChapter("discuss").every(({ state }) => state.updatedRingAlpha === 0)).toBe(true);
  });

  it("rings Sam's clarification and retires its New badge once the reply has been read", () => {
    const { clarification } = REMEMBER_TIMELINE.cues;

    expect(at("remember", clarification.at).state.clarificationRingAlpha).toBe(0);
    expect(at("remember", clarification.at + 400).state.clarificationRingAlpha).toBeCloseTo(1);
    expect(at("remember", clarification.at + PERMALINK_RING_MS).state.clarificationRingAlpha).toBe(
      0,
    );
    expect(
      at("remember", clarification.at + PERMALINK_RING_MS + 500).state.clarificationRingAlpha,
    ).toBe(0);
    expect(at("remember", clarification.readUntil).state.clarificationSeenProgress).toBe(0);
    expect(
      at("remember", clarification.readUntil + NEW_REPLY_BADGE_EXIT_MS).state
        .clarificationSeenProgress,
    ).toBe(1);
    expect(
      sampleChapter("discuss").every(
        ({ state }) => state.clarificationRingAlpha === 0 && state.clarificationSeenProgress === 0,
      ),
    ).toBe(true);
  });

  it("declares the dimmed aperture on exactly two steps", () => {
    expect(DISCUSS_TIMELINE.cues.sourceOpen.spotlight).toBe(true);
    expect(BUILD_TIMELINE.cues.githubCredit.spotlight).toBe(true);
    expect(
      Object.values(TIMELINES)
        .flatMap((timeline) => Object.values(timeline.cues))
        .filter((cue) => cue.spotlight)
        .map((cue) => cue.id),
    ).toEqual(["sourceOpen", "githubCredit"]);
    expect(Object.values(REMEMBER_TIMELINE.cues).every((cue) => !cue.spotlight)).toBe(true);
  });

  it("holds the agent response, reveals teammates and checks, then returns connected", () => {
    const duration = getChapterDuration("build");
    const states = sampleChapter("build");
    const responseHold = states.filter(({ state }) => state.agentReveals.response === 1);
    const final = states.at(-1)?.state;

    expect(duration).toBeGreaterThan(7000);
    expect(states.some(({ state }) => state.view === "agent")).toBe(true);
    expect(states.some(({ state }) => state.view === "github")).toBe(true);
    expect(responseHold.length).toBeGreaterThan(1);
    expect(final).toMatchObject({ view: "conversation", agentPhase: "complete" });
    expect(final?.agentReveals).toEqual(
      expect.objectContaining({
        openingChain: 1,
        leo: 1,
        sam: 1,
        reaction: 1,
        responseChain: 1,
        testFile: 1,
        download: 1,
        pullRequest: 1,
      }),
    );
  });

  it("holds each activity chain until its assistant message has streamed", () => {
    const { assistant: opening, response } = BUILD_TIMELINE.cues;
    const openingStreamedAt = opening.at + messageStreamDuration(AGENT_OPENING);
    const responseStreamedAt = response.at + messageStreamDuration(AGENT_RESPONSE);

    expect(at("build", openingStreamedAt - 1).state.agentReveals.openingChain).toBe(0);
    expect(at("build", opening.readUntil).state.agentReveals.openingChain).toBe(1);
    expect(openingStreamedAt + AGENT_MESSAGE_REVEAL_MS).toBeLessThan(opening.readUntil);
    expect(at("build", responseStreamedAt - 1).state.agentReveals.responseChain).toBe(0);
    expect(at("build", response.readUntil).state.agentReveals.responseChain).toBe(1);
    expect(responseStreamedAt + AGENT_MESSAGE_REVEAL_MS).toBeLessThan(response.readUntil);
  });

  it("uses the settled native hero and source states", () => {
    expect(HERO_STATE).toMatchObject({
      view: "conversation",
      decision: true,
      decisionInsertionProgress: 1,
      decisionProgress: 1,
      agentCardProgress: 1,
      pane: { target: "document-top", position: 0, travel: 0 },
    });
    expect(SOURCE_STATE).toMatchObject({
      view: "source",
      replyCount: 1,
      decision: true,
      decisionInsertionProgress: 1,
      decisionPhase: "published",
      agentPhase: "complete",
      pane: { target: "source-quote", travel: 1 },
    });
    expect(frame("build", 0).state).not.toBe(HERO_STATE);
  });
});
