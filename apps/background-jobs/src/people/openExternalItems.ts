import type { Prisma } from "@reintersect/database";
import type { ExternalResolution } from "./externalResolution.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option } from "effect";

export interface OpenExternalItem {
  readonly target: ExternalResolution["target"];
  readonly id: string;
  readonly personId: string;
  readonly text: string;
}

export type OpenExternalItemsScope =
  | { readonly _tag: "circle"; readonly teamId: string }
  | { readonly _tag: "pair"; readonly memberIds: readonly [string, string] };

export interface LoadOpenExternalItemsOptions {
  readonly organizationId: string;
  readonly personIds: ReadonlyArray<string>;
  readonly scope?: OpenExternalItemsScope;
}

const OPEN_EXTERNAL_ITEMS_MAX = 20;

interface OpenWaitRow {
  readonly id: string;
  readonly personId: string;
  readonly why: string;
}

const messagePair = ([left, right]: readonly [string, string]) => [
  { fromMemberId: left, toMemberId: right },
  { fromMemberId: right, toMemberId: left },
];

const callPair = ([left, right]: readonly [string, string]) => [
  { dmMemberAId: left, dmMemberBId: right },
  { dmMemberAId: right, dmMemberBId: left },
];

const waitScope = (scope: Option.Option<OpenExternalItemsScope>) =>
  Option.match(scope, {
    onNone: () => Option.some<Prisma.ConversationExternalWaitWhereInput>({}),
    onSome: (found) =>
      Match.valueTags(found, {
        circle: ({ teamId }) => Option.some<Prisma.ConversationExternalWaitWhereInput>({ teamId }),
        pair: () => Option.none<Prisma.ConversationExternalWaitWhereInput>(),
      }),
  });

const promiseScope = (scope: Option.Option<OpenExternalItemsScope>) =>
  Option.match(scope, {
    onNone: (): Prisma.PersonPromiseWhereInput => ({}),
    onSome: (found) =>
      Match.valueTags(found, {
        circle: ({ teamId }): Prisma.PersonPromiseWhereInput => ({ teamId }),
        pair: ({ memberIds }): Prisma.PersonPromiseWhereInput => ({
          teamId: null,
          OR: [
            { voiceMemo: { memberChatMessage: { OR: messagePair(memberIds) } } },
            { call: { OR: callPair(memberIds) } },
          ],
        }),
      }),
  });

export const loadOpenExternalItems = Effect.fn("people.openExternalItems")(function* ({
  organizationId,
  personIds,
  scope,
}: LoadOpenExternalItemsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(personIds)) return Array.empty<OpenExternalItem>();

  const scoped = Option.fromNullable(scope);
  const [waits, promises] = yield* Effect.all(
    [
      Option.match(waitScope(scoped), {
        onNone: () => Effect.succeed(Array.empty<OpenWaitRow>()),
        onSome: (where) =>
          db.conversationExternalWait.findMany({
            where: { ...where, organizationId, personId: { in: [...personIds] }, resolvedAt: null },
            orderBy: [{ since: "desc" }, { id: "asc" }],
            take: OPEN_EXTERNAL_ITEMS_MAX,
            select: { id: true, personId: true, why: true },
          }),
      }),
      db.personPromise.findMany({
        where: {
          ...promiseScope(scoped),
          organizationId,
          personId: { in: [...personIds] },
          status: "open",
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: OPEN_EXTERNAL_ITEMS_MAX,
        select: { id: true, personId: true, text: true },
      }),
    ],
    { concurrency: 2 },
  );

  return [
    ...Array.map(
      waits,
      ({ id, personId, why }): OpenExternalItem => ({ target: "wait", id, personId, text: why }),
    ),
    ...Array.map(
      promises,
      ({ id, personId, text }): OpenExternalItem => ({ target: "promise", id, personId, text }),
    ),
  ];
});
