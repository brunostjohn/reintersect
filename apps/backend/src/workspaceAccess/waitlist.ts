import type { JoinWaitlistOptions, MarkApprovedOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { isPublicEmailDomain, normalizeEmailDomain } from "@reintersect/effect/workspaceAccess";
import { Clock, Effect, Option, String } from "effect";
import { DbError } from "#errors/index";
import { scheduleWaitlistStreamEvent } from "./streamEvent";

const dbFailure = (message: string) => () => new DbError({ message });

export const joinWaitlist = Effect.fn("workspaceAccess.joinWaitlist")(function* ({
  user,
}: JoinWaitlistOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const email = String.toLowerCase(user.email);
  const existing = yield* db.waitlist
    .findUnique({ where: { email }, select: { userId: true, source: true } })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.mapError(dbFailure("Failed to read the waitlist")),
    );
  const waitlist = yield* db.waitlist
    .upsert({
      where: { email },
      create: { email, userId: user.id, name: user.name, source: "app" },
      update: { userId: user.id, name: user.name },
    })
    .pipe(Effect.mapError(dbFailure("Failed to join the waitlist")));
  const alreadyJoined = Option.exists(existing, (row) => row.userId !== null);
  const letInByRetool = Option.exists(existing, (row) => row.source === "retool");

  yield* scheduleWaitlistStreamEvent({
    waitlistId: waitlist.id,
    event: Option.match(existing, {
      onNone: () => ({ _tag: "joined", via: "app" }) as const,
      onSome: () => ({ _tag: "account_created" }) as const,
    }),
  }).pipe(Effect.unless(() => alreadyJoined));
  yield* analytics
    .forSubject({ userId: user.id })
    .capture("waitlist_joined", {
      email_domain: normalizeEmailDomain(email).pipe(
        Option.filter((domain) => !isPublicEmailDomain(domain)),
        Option.getOrUndefined,
      ),
      has_landing_signup: Option.exists(existing, (row) => row.source === "landing"),
    })
    .pipe(Effect.unless(() => alreadyJoined || letInByRetool));

  return waitlist;
});

export const markApproved = Effect.fn("workspaceAccess.markApproved")(function* ({
  userId,
  email,
  via,
}: MarkApprovedOptions) {
  const db = yield* PrismaService;

  const normalizedEmail = String.toLowerCase(email);
  const existing = yield* db.waitlist
    .findUnique({ where: { email: normalizedEmail }, select: { accepted: true } })
    .pipe(Effect.mapError(dbFailure("Failed to read the waitlist")));

  if (Option.exists(Option.fromNullable(existing), (row) => row.accepted)) return;

  const now = yield* Clock.currentTimeMillis;
  const approval = {
    accepted: true,
    acceptedAt: new Date(now),
    approvedVia: via,
    userId,
  };

  const waitlist = yield* db.waitlist
    .upsert({
      where: { email: normalizedEmail },
      create: { ...approval, email: normalizedEmail, source: "app" },
      update: approval,
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to approve the waitlist entry")));

  yield* scheduleWaitlistStreamEvent({
    waitlistId: waitlist.id,
    event: { _tag: "approved", via },
  });
});
