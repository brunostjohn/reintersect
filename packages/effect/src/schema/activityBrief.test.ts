import type { HomeBriefEvent, HomeBriefPhrases } from "./activityBrief";
import { describe, expect, it } from "@effect/vitest";
import {
  HOME_BRIEF_MAX_SENTENCES,
  HOME_SINCE_MAX_LINES,
  homeBriefCitationOf,
  homeBriefSectionOf,
  renderHomeBriefLine,
  selectHomeBriefEvents,
  selectHomeSinceEvents,
  templateHomeBriefSentences,
} from "./activityBrief";

const base = {
  title: "Rate limits",
  circleId: "c-1",
  circleName: "Backend",
  participantIds: ["ada", "theo"],
  messageCount: 3,
  messageIds: ["m-1", "m-2", "m-3"],
};

const run = (id: string, at: number): HomeBriefEvent => ({
  _tag: "agentRun",
  ...base,
  id,
  at,
  conversationId: `chat-${id}`,
  agentKind: "claudeCode",
  outcome: "finished",
  outcomeLine: null,
});

const OUTCOME_LINE = "Opened PR #12 in reintersect/reintersect.";

type RunOutcome = Extract<HomeBriefEvent, { _tag: "agentRun" }>["outcome"];

const told = (outcome: RunOutcome): HomeBriefEvent => ({
  _tag: "agentRun",
  ...base,
  id: "told",
  at: 9,
  conversationId: "chat-told",
  agentKind: "claudeCode",
  outcome,
  outcomeLine: OUTCOME_LINE,
});

const decided = (id: string, at: number): HomeBriefEvent => ({
  _tag: "decided",
  ...base,
  id,
  at,
  postId: `post-${id}`,
  actorName: "Ada",
  messageId: "m-1",
  agentKind: null,
});

const agreed = (id: string, at: number): HomeBriefEvent => ({
  _tag: "agreed",
  ...base,
  id,
  at,
  postId: `post-${id}`,
  messageId: null,
  agentKind: null,
});

const moved = (id: string, at: number): HomeBriefEvent => ({
  _tag: "moved",
  ...base,
  id,
  at,
  postId: `post-${id}`,
  phase: "doing",
  messageId: null,
  agentKind: null,
});

describe("home brief events", () => {
  it("orders by section, newest first inside each section", () => {
    const picked = selectHomeBriefEvents([
      moved("m", 5),
      decided("d", 1),
      run("a", 2),
      run("b", 3),
    ]);

    expect(picked.map(({ id }) => id)).toStrictEqual(["b", "a", "d", "m"]);
  });

  it("caps the brief and the since lines", () => {
    const many = Array.from({ length: 20 }, (_, index) => moved(`m-${index}`, index));

    expect(selectHomeBriefEvents(many)).toHaveLength(HOME_BRIEF_MAX_SENTENCES);
    expect(selectHomeSinceEvents(many).map(({ id }) => id)).toHaveLength(HOME_SINCE_MAX_LINES);
    expect(selectHomeSinceEvents(many)[0]?.id).toBe("m-19");
  });

  it("cites the thing each event opens", () => {
    expect(homeBriefCitationOf(run("a", 1))).toStrictEqual({
      kind: "agentChat",
      id: "chat-a",
      messageId: null,
      circleId: "c-1",
      focus: null,
    });
    expect(homeBriefCitationOf(decided("d", 1))).toStrictEqual({
      kind: "conversation",
      id: "post-d",
      messageId: "m-1",
      circleId: "c-1",
      focus: { _tag: "occurrence", occurrenceKey: "status:d" },
    });
    expect(homeBriefCitationOf(agreed("g", 1)).focus).toStrictEqual({
      _tag: "occurrence",
      occurrenceKey: "status:g:agreed",
    });
    expect(homeBriefSectionOf(moved("m", 1))).toBe("moved");
  });
});

describe("renderHomeBriefLine", () => {
  const phrases: HomeBriefPhrases = {
    agentFinished: ({ agent, title }) => `${agent} finished ${title}`,
    agentChanges: ({ agent, title }) => `${agent} changed ${title}`,
    agentFailed: ({ title }) => `${title} failed`,
    decided: ({ name, title }) => `${name} decided ${title}`,
    decidedUnattributed: ({ title }) => `${title} decided`,
    agreed: ({ title, circle }) => `${title} agreed in ${circle}`,
    moved: ({ title, status, circle }) => `${title} is ${status} in ${circle}`,
    recap: ({ title }) => `${title} recap`,
    untitled: () => "Untitled",
    status: ({ phase }) => phase.toUpperCase(),
  };

  it("renders each event with the injected phrases", () => {
    expect(renderHomeBriefLine(run("a", 1), phrases)).toBe("Claude Code finished Rate limits");
    expect(renderHomeBriefLine(decided("d", 1), phrases)).toBe("Ada decided Rate limits");
    expect(renderHomeBriefLine(moved("m", 1), phrases)).toBe("Rate limits is DOING in Backend");
    expect(renderHomeBriefLine({ ...moved("m", 1), title: null }, phrases)).toBe(
      "Untitled is DOING in Backend",
    );
  });

  it("says what an agent run did when the run has an outcome line", () => {
    expect(renderHomeBriefLine(told("finished"), phrases)).toBe(
      `Claude Code finished Rate limits ${OUTCOME_LINE}`,
    );
    expect(renderHomeBriefLine(told("failed"), phrases)).toBe(`Rate limits failed ${OUTCOME_LINE}`);
    expect(renderHomeBriefLine(told("changes"), phrases)).toBe(
      `Claude Code changed Rate limits ${OUTCOME_LINE}`,
    );
  });

  it("builds one cited template sentence per selected event", () => {
    expect(templateHomeBriefSentences([decided("d", 1)], phrases)).toStrictEqual([
      {
        id: "d",
        section: "decided",
        text: "Ada decided Rate limits",
        sure: true,
        citations: [homeBriefCitationOf(decided("d", 1))],
        participantIds: ["ada", "theo"],
        messageCount: 3,
        messageIds: ["m-1", "m-2", "m-3"],
        agentKind: null,
      },
    ]);
  });

  it("carries the agent onto an agent run's template sentence", () => {
    expect(templateHomeBriefSentences([run("a", 1)], phrases)).toMatchObject([
      { section: "agents", agentKind: "claudeCode", messageCount: 3 },
    ]);
  });

  it("puts the outcome line into an agent run's template sentence", () => {
    expect(templateHomeBriefSentences([told("finished"), run("b", 0)], phrases)).toMatchObject([
      { id: "told", text: `Claude Code finished Rate limits ${OUTCOME_LINE}` },
      { id: "b", text: "Claude Code finished Rate limits" },
    ]);
  });
});
