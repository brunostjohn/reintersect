import type {
  CircleNamingOutput,
  CircleReviewOutput,
  LlmEscalationOutput,
} from "@reintersect/chat-import/grouping";
import { Array, Option, pipe, String } from "effect";

const WORKSPACE_DATA = /<workspace_data>\n([\s\S]*?)\n<\/workspace_data>/;

const COMMUNITY_HEADER = /^#(\d+) \(\d+ channels?\)/;

const CHANNEL_HANDLE = /^c\d+$/;

const CIRCLE_HANDLE = /^k\d+$/;

const LIKELY_PREFIX = "likely: ";

const PART_SEPARATOR = " | ";

const CIRCLE_NAME_MAX_WORDS = 3;

const FAKE_CIRCLE_EMOJI = "💬";

const ANNOUNCEMENT_NAME = /announce|news|release|changelog/i;

export const FAKE_REVIEW_ANSWER: CircleReviewOutput = { merges: [], renames: [] };

const dataLines = (prompt: string) =>
  pipe(
    Option.fromNullable(WORKSPACE_DATA.exec(prompt)?.[1]),
    Option.map((block) => block.split("\n")),
    Option.getOrElse(Array.empty<string>),
  );

const firstPart = (line: string) => Array.headNonEmpty(String.split(line, PART_SEPARATOR));

const nameWords = (channelName: string) =>
  pipe(
    channelName.split(/[-_\s]+/),
    Array.filter(String.isNonEmpty),
    Array.map(String.capitalize),
    Array.take(CIRCLE_NAME_MAX_WORDS),
  );

interface NamingCommunity {
  readonly communityId: number;
  readonly firstChannelName: string;
}

const namingCommunities = (lines: ReadonlyArray<string>) =>
  Array.filterMap(lines, (line, index) =>
    Option.map(Option.fromNullable(COMMUNITY_HEADER.exec(line)?.[1]), (id) => ({
      communityId: Number(id),
      firstChannelName: pipe(
        Array.get(lines, index + 1),
        Option.filter((next) => !COMMUNITY_HEADER.test(next)),
        Option.map(firstPart),
        Option.getOrElse(() => `circle ${id}`),
      ),
    })),
  );

const distinctName = (
  taken: ReadonlyArray<string>,
  { communityId, firstChannelName }: NamingCommunity,
) => {
  const words = nameWords(firstChannelName);
  const name = words.join(" ");

  return Array.contains(taken, name)
    ? [...Array.take(words, CIRCLE_NAME_MAX_WORDS - 1), `${communityId}`].join(" ")
    : name;
};

export const fakeNamingAnswer = (prompt: string): CircleNamingOutput => ({
  circles: Array.reduce(
    namingCommunities(dataLines(prompt)),
    Array.empty<CircleNamingOutput["circles"][number]>(),
    (named, community) => {
      const name = distinctName(
        Array.map(named, (circle) => circle.name),
        community,
      );

      return Array.append(named, {
        communityId: community.communityId,
        name,
        emoji: FAKE_CIRCLE_EMOJI,
        description: `The people who work together in #${community.firstChannelName}`,
        kind: "team" as const,
        coherent: true,
      });
    },
  ),
});

const likelyCircle = (parts: ReadonlyArray<string>) =>
  pipe(
    Array.findFirst(parts, String.startsWith(LIKELY_PREFIX)),
    Option.flatMap((likely) => Array.head(likely.slice(LIKELY_PREFIX.length).split(", "))),
  );

const firstCircle = (lines: ReadonlyArray<string>) =>
  pipe(
    Array.findFirst(lines, (line) => CIRCLE_HANDLE.test(firstPart(line))),
    Option.map(firstPart),
  );

export const fakeEscalationAnswer = (prompt: string): LlmEscalationOutput => {
  const lines = dataLines(prompt);
  const fallback = firstCircle(lines);

  return {
    answers: Array.filterMap(lines, (line) => {
      const parts = String.split(line, PART_SEPARATOR);
      const likely = likelyCircle(parts);

      return Option.flatMap(
        Option.liftPredicate(Array.headNonEmpty(parts), (handle) => CHANNEL_HANDLE.test(handle)),
        (handle) =>
          Option.map(
            Option.orElse(likely, () => fallback),
            (circle) => ({
              handle,
              circle,
              kind: "team" as const,
              confident: Option.isSome(likely),
              important: true,
            }),
          ),
      );
    }),
  };
};

export const fakeChannelKindAnswer = (prompt: string) => ({
  answers: Array.map(dataLines(prompt), (line) => {
    const [handle, name = ""] = String.split(line, PART_SEPARATOR);

    return { handle, kind: ANNOUNCEMENT_NAME.test(name) ? "posts" : "chat" };
  }),
});
