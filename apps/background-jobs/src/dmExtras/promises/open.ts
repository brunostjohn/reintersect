import type { PromiseSource } from "@reintersect/chat-structuring/contract";
import type { Prisma } from "@reintersect/database";
import type { ScopedOpenPromise } from "#dmExtras/structure";
import type { OpenPromise } from "./prompt.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Order, pipe, Record } from "effect";

export const OPEN_PROMISE_SCAN = 99;

const OPEN_PROMISE_SELECT = {
  id: true,
  organizationId: true,
  ownerMemberId: true,
  text: true,
  dueAt: true,
  source: true,
  sourceKey: true,
  teamId: true,
  postId: true,
  createdAt: true,
  counterparts: { select: { memberId: true } },
  dmMessage: { select: { createdAt: true } },
  chatMessage: { select: { createdAt: true, saidAt: true, postId: true } },
} satisfies Prisma.MemberPromiseSelect;

type OpenPromiseRow = Prisma.MemberPromiseGetPayload<{ select: typeof OPEN_PROMISE_SELECT }>;

export interface StoredPromise {
  readonly id: string;
  readonly organizationId: string;
  readonly source: PromiseSource;
  readonly teamId: string | null;
  readonly ownerMemberId: string;
  readonly counterpartMemberIds: ReadonlyArray<string>;
}

export interface OpenPromises {
  readonly open: ReadonlyArray<ScopedOpenPromise>;
  readonly stored: HashMap.HashMap<string, StoredPromise>;
}

type LineTimes = Readonly<Record<string, Date>>;

interface SaidRow {
  readonly row: OpenPromiseRow;
  readonly saidAt: Date;
}

export const lineKeyOf = (sourceKey: string) => sourceKey.slice(0, sourceKey.lastIndexOf(":"));

const saidAtOf = (
  { dmMessage, chatMessage, sourceKey, createdAt }: OpenPromiseRow,
  lineTimes: LineTimes,
) =>
  pipe(
    Option.map(Option.fromNullable(dmMessage), (message) => message.createdAt),
    Option.orElse(() =>
      Option.map(
        Option.fromNullable(chatMessage),
        (message) => message.saidAt ?? message.createdAt,
      ),
    ),
    Option.orElse(() => Record.get(lineTimes, lineKeyOf(sourceKey))),
    Option.getOrElse(() => createdAt),
  );

const conversationOf = ({ chatMessage, postId }: OpenPromiseRow) =>
  Option.match(Option.fromNullable(chatMessage), {
    onNone: () => postId,
    onSome: (message) => message.postId,
  });

const newestFirst = Order.reverse(
  Order.mapInput(Order.number, ({ saidAt }: SaidRow) => saidAt.getTime()),
);

export interface LoadOpenPromisesOptions {
  readonly where: Prisma.MemberPromiseWhereInput;
  readonly byConversation: boolean;
  readonly lineTimes: LineTimes;
}

export const loadOpenPromises = Effect.fn("dmExtras.promises.loadOpen")(function* ({
  where,
  byConversation,
  lineTimes,
}: LoadOpenPromisesOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.memberPromise.findMany({
    where: { ...where, status: "open" },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: OPEN_PROMISE_SCAN,
    select: OPEN_PROMISE_SELECT,
  });
  const aliased = pipe(
    Array.map(rows, (row): SaidRow => ({ row, saidAt: saidAtOf(row, lineTimes) })),
    Array.sort(newestFirst),
    Array.map((said, index) => ({ ...said, alias: `P${index + 1}` })),
  );

  return {
    open: Array.map(
      aliased,
      ({ alias, row, saidAt }): ScopedOpenPromise => ({
        alias,
        ownerId: row.ownerMemberId,
        counterpartIds: Array.map(row.counterparts, ({ memberId }) => memberId),
        text: row.text,
        dueAt: Option.getOrNull(
          Option.map(Option.fromNullable(row.dueAt), (dueAt) => dueAt.toISOString()),
        ),
        saidAt: saidAt.toISOString(),
        conversationId: byConversation ? conversationOf(row) : null,
      }),
    ),
    stored: HashMap.fromIterable(
      Array.map(
        aliased,
        ({ alias, row: { id, organizationId, source, teamId, ownerMemberId, counterparts } }) =>
          [
            alias,
            {
              id,
              organizationId,
              source,
              teamId,
              ownerMemberId,
              counterpartMemberIds: Array.map(counterparts, ({ memberId }) => memberId),
            },
          ] as const,
      ),
    ),
  } satisfies OpenPromises;
});

export const aliasIdsOf = (
  openPromises: ReadonlyArray<Pick<OpenPromise, "alias">>,
  stored: HashMap.HashMap<string, StoredPromise>,
) =>
  Record.fromEntries(
    Array.filterMap(openPromises, ({ alias }) =>
      Option.map(HashMap.get(stored, alias), ({ id }) => [alias, id] as const),
    ),
  );
