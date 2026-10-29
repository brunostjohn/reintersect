import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { LoadedStoryUnit } from "#stories/units/types";
import { Array, HashMap, HashSet, Option, pipe, Record } from "effect";
import { STORIES_CORPUS_VERSION, STORIES_WEEKS } from "#evals/stories/corpus/generator";
import { corpusMemos } from "#evals/stories/corpus/memos";
import { MEMBER_COUNT } from "#evals/stories/corpus/people";
import { THEME_SPECS } from "#evals/stories/corpus/themes/index";
import { corpusStoryUnits, sourceGoldByUnitKey } from "#evals/stories/corpus/units";
import {
  canaryIssues,
  sizeIssues,
  themedEligibilityIssues,
  themeIssues,
} from "#evals/stories/corpus/validateThemes";
import { voiceIssues } from "#evals/stories/corpus/validateVoice";

const EXPECTED = {
  publicCircles: 5,
  privateCircles: 2,
  connectedCircles: 1,
  pairs: 6,
  agentChats: 10,
  themes: 14,
  privateThemes: 3,
  crossRoomThemes: 2,
  promotionThemes: 1,
} as const;

const issueWhen = (broken: boolean, issue: string) => (broken ? [issue] : []);

const countIssue = (label: string, actual: number, expected: number) =>
  issueWhen(actual !== expected, `expected ${expected} ${label}, found ${actual}`);

const duplicates = (values: ReadonlyArray<string>) =>
  pipe(
    Array.groupBy(values, (value) => value),
    Record.filter((group) => group.length > 1),
    Record.keys,
  );

const shapeIssues = (corpus: StoriesCorpus) => {
  const themesOfKind = (kind: string) =>
    Array.filter(corpus.themes, (theme) => theme.kind === kind).length;
  const startTimes = Array.map(corpus.units, ({ startedAtMs }) => startedAtMs);

  return [
    ...issueWhen(
      corpus.version !== STORIES_CORPUS_VERSION,
      `corpus version ${corpus.version} is not ${STORIES_CORPUS_VERSION}`,
    ),
    ...countIssue("members", corpus.members.length, MEMBER_COUNT),
    ...countIssue(
      "public circles",
      Array.filter(corpus.circles, (circle) => circle.visibility === "public" && !circle.connected)
        .length,
      EXPECTED.publicCircles,
    ),
    ...countIssue(
      "private circles",
      Array.filter(corpus.circles, (circle) => circle.visibility === "private").length,
      EXPECTED.privateCircles,
    ),
    ...countIssue(
      "connected circles",
      Array.filter(corpus.circles, (circle) => circle.connected).length,
      EXPECTED.connectedCircles,
    ),
    ...countIssue("DM pairs", corpus.pairs.length, EXPECTED.pairs),
    ...countIssue("agent chats", corpus.agentChats.length, EXPECTED.agentChats),
    ...issueWhen(
      !Array.some(corpus.agentChats, (chat) => Array.isNonEmptyReadonlyArray(chat.sharedCircleIds)),
      "no agent chat is shared to a circle",
    ),
    ...countIssue("gold themes", corpus.themes.length, EXPECTED.themes),
    ...countIssue("private-only themes", themesOfKind("private"), EXPECTED.privateThemes),
    ...countIssue("cross-room themes", themesOfKind("crossRoom"), EXPECTED.crossRoomThemes),
    ...countIssue("promotion themes", themesOfKind("promotion"), EXPECTED.promotionThemes),
    ...issueWhen(
      Array.some(startTimes, (atMs) => atMs < corpus.startMs || atMs >= corpus.nowMs),
      `units fall outside the ${STORIES_WEEKS} week window`,
    ),
    ...issueWhen(
      !Array.some(corpus.calls, (call) => Option.isSome(call.summary)),
      "no call has a summary",
    ),
    ...issueWhen(
      !Array.some(corpus.conversations, (conversation) => Option.isSome(conversation.decision)),
      "no conversation records a Decision",
    ),
    ...issueWhen(!Array.isNonEmptyReadonlyArray(corpus.codingSessions), "no coding sessions"),
  ];
};

const idIssues = (corpus: StoriesCorpus, units: ReadonlyArray<LoadedStoryUnit>) => {
  const messageIds = Array.flatMap(
    [...corpus.conversations, ...corpus.dmSessions],
    ({ messages }) => Array.map(messages, ({ id }) => id),
  );
  const themeIds = Array.map(THEME_SPECS, ({ id }) => id);

  return [
    ...Array.map(
      duplicates(Array.map(units, ({ draft }) => draft.sourceKey)),
      (key) => `duplicate unit key ${key}`,
    ),
    ...Array.map(duplicates(messageIds), (id) => `duplicate message id ${id}`),
    ...Array.map(duplicates(themeIds), (id) => `duplicate theme id ${id}`),
    ...Array.map(
      duplicates(Array.map(corpus.units, ({ unitKey }) => unitKey)),
      (key) => `duplicate gold unit ${key}`,
    ),
  ];
};

const goldIssues = (corpus: StoriesCorpus, units: ReadonlyArray<LoadedStoryUnit>) => {
  const goldKeys = HashSet.fromIterable(Array.map(corpus.units, ({ unitKey }) => unitKey));
  const sourceKeys = Array.fromIterable(HashMap.keys(sourceGoldByUnitKey(corpus)));
  const themeIds = HashSet.fromIterable(Array.map(corpus.themes, ({ id }) => id));

  return [
    ...Array.filterMap(units, ({ draft }) =>
      Option.liftPredicate(
        `pipeline unit ${draft.sourceKey} has no gold (a DM session split or merged)`,
        () => !HashSet.has(goldKeys, draft.sourceKey),
      ),
    ),
    ...Array.filterMap(sourceKeys, (key) =>
      Option.liftPredicate(
        `source ${key} produced no pipeline unit`,
        () => !HashSet.has(goldKeys, key),
      ),
    ),
    ...Array.flatMap(corpus.units, (unit) => [
      ...issueWhen(
        unit.gateKey === "" || unit.roomKey === "",
        `gold unit ${unit.unitKey} has no gate or room`,
      ),
      ...issueWhen(
        Option.isSome(unit.themeId) !== (unit.role === "theme"),
        `gold unit ${unit.unitKey} has role ${unit.role} but theme ${Option.getOrElse(unit.themeId, () => "none")}`,
      ),
      ...issueWhen(
        Option.exists(unit.themeId, (id) => !HashSet.has(themeIds, id)),
        `gold unit ${unit.unitKey} names an unknown theme`,
      ),
    ]),
  ];
};

export const validateStoriesCorpus = (corpus: StoriesCorpus) => {
  const units = corpusStoryUnits(corpus);

  return [
    ...shapeIssues(corpus),
    ...idIssues(corpus, units),
    ...goldIssues(corpus, units),
    ...themedEligibilityIssues(corpus),
    ...themeIssues({ corpus, units }),
    ...canaryIssues({ corpus, units }),
    ...sizeIssues(corpus),
    ...voiceIssues({ corpus, units }),
  ];
};

export const corpusSummary = (corpus: StoriesCorpus) => ({
  version: corpus.version,
  seed: corpus.seed,
  units: corpus.units.length,
  eligible: Array.filter(corpus.units, ({ eligible }) => eligible).length,
  themed: Array.filter(corpus.units, ({ role }) => role === "theme").length,
  decoys: pipe(
    Array.filter(corpus.units, ({ role }) => role !== "theme"),
    Array.groupBy(({ role }) => role),
    Record.map((group) => group.length),
  ),
  rooms: Array.dedupe(Array.map(corpus.units, ({ roomKey }) => roomKey)).length,
  themes: corpus.themes.length,
  voiceMemos: corpusMemos(corpus).length,
  roomMeetings: Array.filter(corpus.calls, ({ voices }) => Array.isNonEmptyReadonlyArray(voices))
    .length,
  canaries: Array.map(corpus.canaries, ({ token, home }) => `${token} in ${home}`),
});
