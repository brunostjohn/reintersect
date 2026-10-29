import type { WriterFixture } from "#evals/stories/write/fixtures";
import type { StatusCase, StatusCaseAuthor } from "#evals/stories/write/statusCases";
import type { EvidenceDraft } from "#stories/write/evidence/types";
import type { StoryPassBuilt } from "#stories/write/loopTypes";
import type { StoryPassContext } from "#stories/write/types";
import { conversationSourceKey, StoryAudience } from "@reintersect/effect/schema";
import { Array, DateTime, Duration, HashMap, Option, Tuple } from "effect";
import { STATUS_CASES } from "#evals/stories/write/statusCases";
import { titleBlockView } from "#stories/write/blockList";
import { cutExcerpt, joinSentences } from "#stories/write/evidence/excerpt";
import { storyPhaseOfConversation, supportedStoryPhases } from "#stories/write/evidence/phase";
import { keyEvidence } from "#stories/write/evidence/rank";
import { renderBlocks } from "#stories/write/renderBlocks";
import { StoryPass } from "#stories/write/types";

export const STATUS_FIXTURE_NOW = DateTime.unsafeMake("2026-10-25T12:00:00.000Z");

const STATUS_TEAM_ID = "team_status_eval";

const MEMBERS: Readonly<Record<StatusCaseAuthor, { readonly id: string; readonly name: string }>> =
  {
    ana: { id: "member_status_ana", name: "Ana" },
    kai: { id: "member_status_kai", name: "Kai" },
    lee: { id: "member_status_lee", name: "Lee" },
  };

const EMPTY_READ: StoryPassContext["read"] = {
  doc: { type: "doc", content: [] },
  blocks: [],
  coreSeq: 0,
};

const daysAgo = (days: number) =>
  DateTime.subtractDuration(STATUS_FIXTURE_NOW, Duration.days(days));

const caseDrafts = (status: StatusCase) => {
  const postId = `post_${status.id}`;
  const sourceKey = conversationSourceKey(postId);

  return [
    ...Array.map(
      status.messages,
      (message, index): EvidenceDraft => ({
        id: `message:${status.id}:${index}`,
        kind: "message",
        provenance: { kind: "reply", ref: `reply_${status.id}_${index}`, quote: null },
        gate: null,
        at: daysAgo(message.daysAgo),
        authorMemberId: MEMBERS[message.author].id,
        sourceKey,
        excerpt: message.text,
        phase: null,
        run: { kind: "circle", teamId: STATUS_TEAM_ID },
      }),
    ),
    ...Array.map(
      status.cards,
      (card, index): EvidenceDraft => ({
        id: `cardLine:${status.id}:${index}`,
        kind: "cardLine",
        provenance: { kind: "post", ref: `${postId}_${index}`, quote: null },
        gate: null,
        at: daysAgo(card.daysAgo),
        authorMemberId: null,
        sourceKey: conversationSourceKey(`${postId}_${index}`),
        excerpt: cutExcerpt(
          joinSentences([card.title, `Phase: ${card.phase}`, `Where it stands: ${card.line}`]),
        ),
        phase: storyPhaseOfConversation(card.phase),
      }),
    ),
    ...Array.map(
      status.decisions,
      (decision, index): EvidenceDraft => ({
        id: `decision:${status.id}:${index}`,
        kind: "decision",
        provenance: { kind: "decision", ref: `decision_${status.id}_${index}`, quote: null },
        gate: null,
        at: daysAgo(decision.daysAgo),
        authorMemberId: MEMBERS.ana.id,
        sourceKey,
        excerpt: cutExcerpt(joinSentences([`Decision: ${decision.title}`])),
        phase: null,
      }),
    ),
  ];
};

const statusFixture = (status: StatusCase): WriterFixture => {
  const entries = keyEvidence(caseDrafts(status));
  const title = { emoji: status.emoji, title: status.title, lastHumanEditAt: Option.none() };
  const blocks = [titleBlockView({ title, owner: "writer" })];
  const labels = {
    people: new Map(Array.map(Object.values(MEMBERS), ({ id, name }) => [id, name] as const)),
    gates: new Map(),
  };
  const times = Array.sort(
    Array.map(entries, ({ at }) => at),
    DateTime.Order,
  );
  const ctx: StoryPassContext = {
    storyId: `story-status-${status.id}`,
    pass: StoryPass.Audience(),
    covered: (gate) => gate === null,
    evidence: new Map(Array.map(entries, (entry) => [entry.key, entry] as const)),
    blocks,
    title,
    status: { phase: "discussing", phaseSource: "machine", phaseChangedAt: STATUS_FIXTURE_NOW },
    waitingOnCandidates: new Set(Array.map(status.waitingOn, (author) => MEMBERS[author].id)),
    sourcePhases: supportedStoryPhases(Array.map(status.cards, ({ phase }) => phase)),
    sourceTitles: Array.map(status.cards, ({ title: cardTitle }) => cardTitle),
    deletedSentences: [],
    storyStartedAt: Option.getOrElse(Array.head(times), () => STATUS_FIXTURE_NOW),
    storyCreatedAt: STATUS_FIXTURE_NOW,
    now: STATUS_FIXTURE_NOW,
    read: EMPTY_READ,
    unsettledBlockIds: new Set(),
  };
  const built: StoryPassBuilt = {
    ctx,
    since: Option.none(),
    movedSources: status.cards.length + status.decisions.length + 1,
    audienceLabel: "everyone in the workspace",
    lastActivityAt: Option.getOrElse(Array.last(times), () => STATUS_FIXTURE_NOW),
    labels,
    renderedBlocks: renderBlocks(blocks, labels),
    renderedGuidance: "",
    renderedEdits: "",
  };

  return {
    id: `status:${status.id}`,
    seed: 0,
    themeId: `status:${status.id}`,
    week: 0,
    pass: StoryPass.Audience(),
    audience: StoryAudience.Workspace(),
    readers: [],
    built,
  };
};

export const statusFixtures = () => Array.map(STATUS_CASES, statusFixture);

export const STATUS_GOLD = HashMap.fromIterable(
  Array.map(STATUS_CASES, ({ id, gold }) => Tuple.make(`status:${id}`, gold)),
);
