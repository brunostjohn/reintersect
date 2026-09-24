import type { Prisma } from "@reintersect/database";
import type { KnowHowPromptOptions } from "#ai/prompts/knowHow";
import { containsSecretShape } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Order, pipe } from "effect";

const KNOWHOW_TEAMMATE = "a teammate";

const KNOWHOW_NAME_ESCAPE = /[.*+?^${}()|[\]\\]/g;

const MEMBER_NAME_SELECT = {
  slug: true,
  user: { select: { name: true, firstName: true, lastName: true } },
} satisfies Prisma.MemberSelect;

type MemberNameRow = Prisma.MemberGetPayload<{ select: typeof MEMBER_NAME_SELECT }>;

export type KnowHowRejection = "empty" | "member_name" | "secret_shape";

export interface KnowHowNamesOptions {
  readonly names: ReadonlyArray<string>;
  readonly text: string;
}

export interface KnowHowPayloadOptions {
  readonly names: ReadonlyArray<string>;
  readonly previous: string;
  readonly statements: ReadonlyArray<string>;
}

export interface KnowHowRejectionOptions {
  readonly names: ReadonlyArray<string>;
  readonly narrative: string;
}

const byLengthDesc = Order.reverse(Order.mapInput(Order.number, (name: string) => name.length));

const memberNameTokens = ({ slug, user }: MemberNameRow) => [
  user.name,
  user.firstName,
  user.lastName,
  user.firstName === null || user.lastName === null ? null : `${user.firstName} ${user.lastName}`,
  slug,
];

const nameMatcher = (name: string) =>
  new RegExp(`\\b${name.replace(KNOWHOW_NAME_ESCAPE, "\\$&")}\\b`, "gi");

export const activeMemberNames = Effect.fn("memory.knowHow.memberNames")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: { organizationId, deactivated: false },
    select: MEMBER_NAME_SELECT,
  });

  return pipe(
    members,
    Array.flatMap(memberNameTokens),
    Array.filterMap((token) =>
      pipe(
        Option.fromNullable(token),
        Option.map((name) => name.trim()),
        Option.filter((name) => name.length > 1),
      ),
    ),
    Array.dedupe,
    Array.sort(byLengthDesc),
  );
});

export const withoutMemberNames = ({ names, text }: KnowHowNamesOptions) =>
  Array.reduce(names, text, (value, name) => value.replace(nameMatcher(name), KNOWHOW_TEAMMATE));

const containsMemberName = ({ names, text }: KnowHowNamesOptions) =>
  Array.some(names, (name) => nameMatcher(name).test(text));

export const knowHowPayload = ({
  names,
  previous,
  statements,
}: KnowHowPayloadOptions): KnowHowPromptOptions => ({
  previous: withoutMemberNames({ names, text: previous }),
  statements: Array.map(statements, (statement) => withoutMemberNames({ names, text: statement })),
});

const rejectionWhen = (fires: boolean, reason: KnowHowRejection) =>
  fires ? Option.some(reason) : Option.none<KnowHowRejection>();

export const knowHowRejection = ({ names, narrative }: KnowHowRejectionOptions) =>
  rejectionWhen(narrative.trim().length === 0, "empty").pipe(
    Option.orElse(() =>
      rejectionWhen(containsMemberName({ names, text: narrative }), "member_name"),
    ),
    Option.orElse(() => rejectionWhen(containsSecretShape(narrative), "secret_shape")),
  );
