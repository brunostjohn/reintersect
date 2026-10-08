import type { CreateInviteCodeRequest, IdRequest, UpdateInviteCodeRequest } from "./schemas";
import { type Prisma, PrismaService } from "@reintersect/database";
import {
  generateInviteCode,
  inviteCodeLink,
  normalizeInviteCode,
} from "@reintersect/effect/workspaceAccess";
import { Array, Clock, Effect, Option, Predicate } from "effect";
import {
  InviteCodeMalformed,
  InviteCodeTaken,
  ReferralNoteNotAllowed,
  WaitlistNotFound,
} from "./errors";

const USED_BY_LIMIT = 20;

export const INVITE_CODE_SELECT = {
  id: true,
  code: true,
  organizationId: true,
  maxUses: true,
  useCount: true,
  expiresAt: true,
  revokedAt: true,
  note: true,
  createdBy: true,
  createdAt: true,
  organization: { select: { id: true, name: true, slug: true } },
  waitlist: {
    select: { email: true, name: true, acceptedAt: true },
    orderBy: [{ acceptedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    take: USED_BY_LIMIT,
  },
} as const satisfies Prisma.InviteCodeSelect;

export type InviteCodeRow = Prisma.InviteCodeGetPayload<{ select: typeof INVITE_CODE_SELECT }>;

export const toInviteCode = (row: InviteCodeRow) => ({
  id: row.id,
  code: row.code,
  link: inviteCodeLink(row.code),
  kind: row.organizationId === null ? ("admin" as const) : ("referral" as const),
  workspace: row.organization,
  maxUses: row.maxUses,
  useCount: row.useCount,
  expiresAt: row.expiresAt,
  revokedAt: row.revokedAt,
  note: row.note,
  createdBy: row.createdBy,
  createdAt: row.createdAt,
  usedBy: Array.map(row.waitlist, ({ email, name, acceptedAt }) => ({
    email,
    name,
    at: acceptedAt,
  })),
});

const notFound = () => new WaitlistNotFound({ message: "Invite code not found." });

interface CreateInviteCodeOptions extends CreateInviteCodeRequest {
  readonly caller: string;
}

export const createInviteCode = Effect.fn("waitlist.createInviteCode")(function* ({
  code,
  maxUses,
  expiresAt,
  note,
  caller,
}: CreateInviteCodeOptions) {
  const db = yield* PrismaService;

  const insert = (value: string) =>
    db.inviteCode
      .createMany({
        data: [{ code: value, maxUses, expiresAt, note, createdBy: caller }],
        skipDuplicates: true,
      })
      .pipe(
        Effect.filterOrFail(
          ({ count }) => count === 1,
          () => new InviteCodeTaken({ message: `The code ${value} is already taken.` }),
        ),
        Effect.zipRight(
          db.inviteCode.findUniqueOrThrow({ where: { code: value }, select: INVITE_CODE_SELECT }),
        ),
      );
  const generated = generateInviteCode.pipe(Effect.flatMap(insert));
  const row = yield* Option.match(Option.fromNullable(code), {
    onNone: () => generated.pipe(Effect.catchTag("InviteCodeTaken", () => generated)),
    onSome: (custom) =>
      Option.match(normalizeInviteCode(custom), {
        onNone: () => new InviteCodeMalformed({ message: "Codes use 4 to 32 letters or digits." }),
        onSome: insert,
      }),
  });

  return toInviteCode(row);
});

export const updateInviteCode = Effect.fn("waitlist.updateInviteCode")(function* ({
  id,
  maxUses,
  expiresAt,
  note,
}: UpdateInviteCodeRequest) {
  const db = yield* PrismaService;

  yield* db.inviteCode.findUnique({ where: { id }, select: { organizationId: true } }).pipe(
    Effect.flatMap(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", notFound),
    Effect.filterOrFail(
      ({ organizationId }) => organizationId === null || Predicate.isNullable(note),
      () =>
        new ReferralNoteNotAllowed({
          message: "Referral codes sync to their workspace, so they cannot carry a note.",
        }),
    ),
  );
  const row = yield* db.inviteCode
    .update({ where: { id }, data: { maxUses, expiresAt, note }, select: INVITE_CODE_SELECT })
    .pipe(Effect.catchTag("PrismaRecordNotFoundError", notFound));

  return toInviteCode(row);
});

export const revokeInviteCode = Effect.fn("waitlist.revokeInviteCode")(function* ({
  id,
}: IdRequest) {
  const db = yield* PrismaService;

  const revokedAt = new Date(yield* Clock.currentTimeMillis);
  yield* db.inviteCode.updateMany({ where: { id, revokedAt: null }, data: { revokedAt } });
  const row = yield* db.inviteCode
    .findUnique({ where: { id }, select: INVITE_CODE_SELECT })
    .pipe(Effect.flatMap(Option.fromNullable), Effect.catchTag("NoSuchElementException", notFound));

  return toInviteCode(row);
});
