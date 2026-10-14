import type { Prisma } from "@reintersect/database/generatedClient";
import type { SeedPerson } from "./people";
import type { SeedProfile } from "./profile";
import { CORPUS } from "@reintersect/chat-structuring/corpus";
import {
  createPrng,
  type ScriptMessage,
  scriptMessages,
} from "@reintersect/chat-structuring/script";
import { Array, Option, Order, pipe, Record } from "effect";
import {
  DM_GAP_SECONDS,
  DM_HOUR_WEIGHTS,
  DM_MESSAGES_PER_PAIR,
  DM_WEEKDAY_WEIGHTS,
  quantileAt,
} from "./calibration";
import { nameRewriter } from "./cast";
import { textDocument } from "./document";
import { combineSeed, seedId } from "./ids";
import { weightedMoment } from "./moments";
import { personByKey } from "./people";

interface Exchange {
  readonly firstId: string;
  readonly firstName: string;
  readonly secondName: string;
  readonly messages: ReadonlyArray<ScriptMessage>;
}

const REFERENCE = /\[ref:(?:url:)?([^\]\s]+)\]/g;
const SOURCES_PER_PAIR = 6;
const UNREAD_EVERY = 4;
const MAX_UNREAD = 2;

const byVolume = Order.reverse(
  Order.mapInput(
    Order.number,
    ([, list]: readonly [string, ReadonlyArray<ScriptMessage>]) => list.length,
  ),
);

const EXCHANGES = Array.flatMap(CORPUS, (script) => {
  const nameOf = (id: string) =>
    Option.getOrElse(
      Option.map(
        Array.findFirst(script.people, (person) => person.id === id),
        ({ name }) => name,
      ),
      () => id,
    );

  return pipe(
    scriptMessages(script),
    Array.filter(({ gold }) => gold !== "smalltalk"),
    Array.groupBy(({ gold }) => gold),
    Record.values,
    Array.filterMap((messages) => {
      const [first, second] = pipe(
        Array.groupBy(messages, ({ authorId }) => authorId),
        Record.toEntries,
        Array.sort(byVolume),
        Array.map(([authorId]) => authorId),
      );

      if (first === undefined || second === undefined) return Option.none();

      return Option.some<Exchange>({
        firstId: first,
        firstName: nameOf(first),
        secondName: nameOf(second),
        messages: Array.filter(
          messages,
          ({ authorId }) => authorId === first || authorId === second,
        ),
      });
    }),
  );
});

interface PairOptions {
  readonly profile: SeedProfile;
  readonly nowMs: number;
  readonly pair: readonly [SeedPerson, SeedPerson];
  readonly index: number;
}

const pairLines = ([a, b]: readonly [SeedPerson, SeedPerson], index: number) =>
  Array.flatMap(Array.range(0, SOURCES_PER_PAIR - 1), (offset) =>
    pipe(
      Array.get(EXCHANGES, (index * SOURCES_PER_PAIR + offset) % EXCHANGES.length),
      Option.match({
        onNone: () => [],
        onSome: ({ firstId, firstName, secondName, messages }) => {
          const rewrite = nameRewriter({ [firstName]: a.firstName, [secondName]: b.firstName });

          return Array.map(messages, ({ authorId, text }) => ({
            fromA: authorId === firstId,
            text: rewrite(text).replaceAll(REFERENCE, "$1"),
          }));
        },
      }),
    ),
  );

const pairMessages = ({ profile, nowMs, pair, index }: PairOptions) => {
  const [a, b] = pair;
  const key = `dm:${a.key}:${b.key}`;
  const prng = createPrng(combineSeed(profile.seed, key));
  const count = Math.max(2, Math.round(quantileAt(DM_MESSAGES_PER_PAIR, prng.float())));
  const lines = Array.take(pairLines(pair, index), count);
  const start = weightedMoment({
    prng,
    nowMs,
    days: profile.days,
    weekdayWeights: DM_WEEKDAY_WEIGHTS,
    hourWeights: DM_HOUR_WEIGHTS,
  });
  const [, timed] = Array.mapAccum(lines, start, (atMs, line, position) => [
    atMs + quantileAt(DM_GAP_SECONDS, prng.float()) * 1000,
    { ...line, sentAt: Math.min(atMs, nowMs - (lines.length - position) * 1000) },
  ]);

  return Array.map(timed, ({ fromA, text, sentAt }, position) => {
    const at = new Date(Math.round(sentAt));

    return {
      id: seedId(`${profile.idPrefix}d`, `${key}:${position}`),
      content: textDocument(text),
      fromMemberId: fromA ? a.memberId : b.memberId,
      toMemberId: fromA ? b.memberId : a.memberId,
      createdAt: at,
      updatedAt: at,
    } satisfies Prisma.MemberChatMessageCreateManyInput;
  });
};

interface ConversationRowsOptions {
  readonly profile: SeedProfile;
  readonly messages: ReadonlyArray<ReturnType<typeof pairMessages>[number]>;
  readonly pair: readonly [SeedPerson, SeedPerson];
  readonly unread: boolean;
}

const conversationRows = ({ profile, messages, pair: [a, b], unread }: ConversationRowsOptions) =>
  Array.map([[a, b] as const, [b, a] as const], ([from, to]) => {
    const incoming = Array.filter(messages, ({ fromMemberId }) => fromMemberId === from.memberId);
    const trailing = Array.takeWhile(
      Array.reverse(messages),
      ({ fromMemberId }) => fromMemberId === from.memberId,
    );
    const unreadCount = unread ? Math.min(MAX_UNREAD, trailing.length) : 0;

    return {
      id: seedId(`${profile.idPrefix}c`, `${from.memberId}:${to.memberId}`),
      fromMemberId: from.memberId,
      toMemberId: to.memberId,
      lastReadMessageId: Option.getOrNull(
        Option.map(Array.get(incoming, incoming.length - 1 - unreadCount), ({ id }) => id),
      ),
      unreadCount,
      messageCount: messages.length,
      eventCount: messages.length,
    } satisfies Prisma.MemberChatConversationCreateManyInput;
  });

export const directMessageRows = (profile: SeedProfile, nowMs: number) =>
  pipe(
    profile.dmPairs,
    Array.filterMap(([left, right]) =>
      Option.all([personByKey(profile.people, left), personByKey(profile.people, right)] as const),
    ),
    Array.map((pair, index) => {
      const messages = pairMessages({ profile, nowMs, pair, index });

      return {
        messages,
        conversations: conversationRows({
          profile,
          messages,
          pair,
          unread: index % UNREAD_EVERY === 1,
        }),
      };
    }),
  );
