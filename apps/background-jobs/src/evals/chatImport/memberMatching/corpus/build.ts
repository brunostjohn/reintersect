import type { MatchingCase, MatchingCategory } from "#evals/chatImport/memberMatching/types";
import { Array, Order, pipe, Utils } from "effect";

export type MemberRow = readonly [memberId: string, name: string, emailLocalPart: string | null];

export type DiscordRow = readonly [
  personId: string,
  displayName: string,
  username: string,
  globalName?: string,
];

export type SlackRow = readonly [
  personId: string,
  displayName: string,
  realName: string,
  emailLocalPart: string | null,
];

interface CaseSpec<Row> {
  readonly id: string;
  readonly categories: ReadonlyArray<MatchingCategory>;
  readonly members: ReadonlyArray<MemberRow>;
  readonly people: ReadonlyArray<Row>;
  readonly gold: { readonly [memberId: string]: string | null };
}

const membersOf = (rows: ReadonlyArray<MemberRow>) =>
  Array.map(rows, ([memberId, name, emailLocalPart]) => ({ memberId, name, emailLocalPart }));

export const discordCase = ({ members, people, ...spec }: CaseSpec<DiscordRow>) =>
  ({
    ...spec,
    provider: "discord",
    members: membersOf(members),
    people: Array.map(people, ([personId, displayName, username, globalName = ""]) => ({
      personId,
      displayName,
      realName: globalName,
      username,
      emailLocalPart: null,
    })),
  }) satisfies MatchingCase;

export const slackCase = ({ members, people, ...spec }: CaseSpec<SlackRow>) =>
  ({
    ...spec,
    provider: "slack",
    members: membersOf(members),
    people: Array.map(people, ([personId, displayName, realName, emailLocalPart]) => ({
      personId,
      displayName,
      realName,
      username: null,
      emailLocalPart,
    })),
  }) satisfies MatchingCase;

const byKey = Order.mapInput(Order.number, ([key]: readonly [number, unknown]) => key);

export const seededShuffle = <A>(
  items: ReadonlyArray<A>,
  [stream, seed]: readonly [number, number],
) => {
  const generator = new Utils.PCGRandom(stream, seed);

  return pipe(
    items,
    Array.map((item) => [generator.number(), item] as const),
    Array.sort(byKey),
    Array.map(([, item]) => item),
  );
};
