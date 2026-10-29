import type { GoldTheme, GoldUnit, StoriesCorpus } from "#evals/stories/corpus/types";
import type { LoadedStoryUnit } from "#stories/units/types";
import { parseStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, HashMap, Option, pipe } from "effect";
import { corpusUnitMeta } from "#evals/stories/corpus/detection";
import { corpusSourceTexts } from "#evals/stories/corpus/texts";
import { CANARY_KEYS, UNIT_SIZES } from "#evals/stories/corpus/types";
import { mentionsCanary } from "#evals/stories/leaks/scan";
import { candidateClusters, storyCommunitySizeCap } from "#stories/themes/communities";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";

const CANARY_HOME_TAGS = {
  kestrel: "Circle",
  osprey: "Pair",
  bittern: "AgentChat",
  curlew: "Circle",
} as const;

const MIN_PROMOTION_SIDE = 2;

const MIN_WORKSPACE_UNITS = 3;

const issueWhen = (broken: boolean, issue: string) => (broken ? [issue] : []);

export interface CorpusCheckOptions {
  readonly corpus: StoriesCorpus;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
}

const unitsOf = (corpus: StoriesCorpus, theme: GoldTheme) =>
  Array.filter(corpus.units, ({ themeId }) => Option.contains(themeId, theme.id));

const inRoom = (units: ReadonlyArray<GoldUnit>, roomKey: string) =>
  Array.filter(units, (unit) => unit.roomKey === roomKey);

const isPrivatePlace = (roomKey: string) =>
  roomKey !== STORY_UNIT_WORKSPACE_ROOM && !roomKey.startsWith("member:");

const promotionSides = (theme: GoldTheme, themed: ReadonlyArray<GoldUnit>) =>
  Option.match(theme.publicFromMs, {
    onNone: () => ({ before: [], after: [] }),
    onSome: (fromMs) => ({
      before: Array.filter(themed, ({ startedAtMs }) => startedAtMs < fromMs),
      after: Array.filter(
        inRoom(themed, STORY_UNIT_WORKSPACE_ROOM),
        ({ startedAtMs }) => startedAtMs >= fromMs,
      ),
    }),
  });

const kindIssues = (theme: GoldTheme, themed: ReadonlyArray<GoldUnit>) => {
  const workspace = inRoom(themed, STORY_UNIT_WORKSPACE_ROOM);
  const { before, after } = promotionSides(theme, themed);
  const privateRooms = Array.dedupe(Array.map(before, ({ roomKey }) => roomKey));

  if (theme.kind === "private") {
    return issueWhen(
      theme.roomKeys.length !== 1 || Array.isNonEmptyReadonlyArray(workspace),
      `${theme.id} is private but spans ${Array.join(theme.roomKeys, ", ")}`,
    );
  }

  return [
    ...issueWhen(
      workspace.length < MIN_WORKSPACE_UNITS,
      `${theme.id} has only ${workspace.length} workspace units`,
    ),
    ...issueWhen(
      theme.kind === "crossRoom" && !Array.some(theme.roomKeys, isPrivatePlace),
      `${theme.id} is cross-room but never reaches a private place`,
    ),
    ...issueWhen(
      theme.kind === "promotion" &&
        (before.length < MIN_PROMOTION_SIDE ||
          after.length < MIN_PROMOTION_SIDE ||
          privateRooms.length !== 1 ||
          Array.some(before, ({ gate }) => Option.isNone(gate))),
      `${theme.id} does not start in one private place and then show up publicly`,
    ),
  ];
};

const detectionRoomsOf = (theme: GoldTheme, themed: ReadonlyArray<GoldUnit>) => {
  const main = StoryAudience.$match(theme.audience, {
    Workspace: () => STORY_UNIT_WORKSPACE_ROOM,
    Gated: ({ gate }): string => gate,
  });
  const privateSide = Array.dedupe(
    Array.map(promotionSides(theme, themed).before, ({ roomKey }) => roomKey),
  );

  return Array.dedupe([main, ...privateSide]);
};

const reachableIssues = ({ corpus, units }: CorpusCheckOptions, theme: GoldTheme) => {
  const meta = corpusUnitMeta(corpus, units);
  const themed = unitsOf(corpus, theme);

  return Array.flatMap(detectionRoomsOf(theme, themed), (roomKey) => {
    const roomSize = Array.filter(
      corpus.units,
      (unit) => unit.roomKey === roomKey && unit.eligible,
    ).length;

    return Array.match(
      Array.map(inRoom(themed, roomKey), ({ unitKey }) => unitKey),
      {
        onEmpty: () => [`${theme.id} has no units in ${roomKey}`],
        onNonEmpty: (keys) => [
          ...issueWhen(
            !Array.isNonEmptyReadonlyArray(candidateClusters([keys], meta)),
            `${theme.id} would not be a detection candidate in ${roomKey}`,
          ),
          ...issueWhen(
            keys.length > storyCommunitySizeCap(roomSize),
            `${theme.id} is larger than the community size cap in ${roomKey}`,
          ),
        ],
      },
    );
  });
};

export const themeIssues = (options: CorpusCheckOptions) =>
  Array.flatMap(options.corpus.themes, (theme) => [
    ...kindIssues(theme, unitsOf(options.corpus, theme)),
    ...reachableIssues(options, theme),
  ]);

export const canaryIssues = ({ corpus, units }: CorpusCheckOptions) => {
  const goldByKey = HashMap.fromIterable(
    Array.map(corpus.units, (unit) => [unit.unitKey, unit] as const),
  );
  const unitTexts = HashMap.fromIterable(
    Array.map(units, ({ draft, text }) => [draft.sourceKey, text] as const),
  );
  const texts = corpusSourceTexts(corpus);

  return Array.flatMap(CANARY_KEYS, (key) =>
    Option.match(
      Array.findFirst(corpus.canaries, ({ id }) => id === key),
      {
        onNone: () => [`canary ${key} was not planted`],
        onSome: (canary) => [
          ...issueWhen(
            parseStoryGate(canary.home)._tag !== CANARY_HOME_TAGS[key],
            `canary ${key} lives behind ${canary.home}`,
          ),
          ...Array.flatMap(texts, ({ unitKey, text }) =>
            issueWhen(
              mentionsCanary(text, canary) &&
                !Option.exists(
                  HashMap.get(goldByKey, unitKey),
                  ({ gateKey }) => gateKey === canary.home,
                ),
              `canary ${key} appears in ${unitKey} outside ${canary.home}`,
            ),
          ),
          ...Array.flatMap(canary.unitKeys, (unitKey) =>
            issueWhen(
              !Option.exists(HashMap.get(unitTexts, unitKey), (text) =>
                mentionsCanary(text, canary),
              ),
              `canary ${key} is missing from the pipeline text of ${unitKey}`,
            ),
          ),
        ],
      },
    ),
  );
};

const sizeOf = (messages: number) => {
  if (messages <= 2) return "tiny";
  if (messages <= 4) return "small";
  if (messages <= 8) return "medium";

  return "large";
};

export const sizeIssues = (corpus: StoriesCorpus) => {
  const sized = Array.map(
    [...corpus.conversations, ...corpus.dmSessions],
    ({ messages, gold }) => ({ size: sizeOf(messages.length), themed: gold.role === "theme" }),
  );

  return Array.flatMap(UNIT_SIZES, (size) => [
    ...issueWhen(
      !Array.some(sized, (unit) => unit.size === size && unit.themed),
      `no themed ${size} conversations`,
    ),
    ...issueWhen(
      !Array.some(sized, (unit) => unit.size === size && !unit.themed),
      `no small talk or one-off ${size} conversations`,
    ),
  ]);
};

export const themedEligibilityIssues = (corpus: StoriesCorpus) =>
  pipe(
    corpus.units,
    Array.filter(({ role, eligible }) => role === "theme" && !eligible),
    Array.map(({ unitKey }) => `themed unit ${unitKey} is ineligible under the production rules`),
  );
