import type { PassportSubject, PassportViewer } from "./types";
import { Effect, Option } from "effect";
import { readCachedPassport, readCachedVerdict, writeCachedPassport } from "./cache";
import { computePassport } from "./compute";
import { PassportUnavailableError } from "./errors";
import { passportEnabled } from "./flag";

const subjectOf = ({ org, member, user }: PassportViewer) =>
  ({ memberId: member.id, orgId: org.id, userId: user.id }) satisfies PassportSubject;

const computeAndCache = Effect.fn("passport.computeAndCache")(function* (subject: PassportSubject) {
  const passport = yield* computePassport(subject);

  yield* writeCachedPassport({ subject, passport });

  return passport;
});

export const passportFor = Effect.fn("passport.get")(function* (viewer: PassportViewer) {
  const enabled = yield* passportEnabled(viewer);

  if (!enabled) return yield* new PassportUnavailableError({ reason: "disabled" });

  const subject = subjectOf(viewer);
  const cached = yield* readCachedPassport(subject);

  yield* Effect.annotateCurrentSpan("passport.cache_hit", Option.isSome(cached));

  if (Option.isSome(cached)) return cached.value;

  const computed = yield* computeAndCache(subject);

  return yield* Option.match(computed, {
    onNone: () => Effect.fail(new PassportUnavailableError({ reason: "not_eligible" })),
    onSome: Effect.succeed,
  });
});

export const passportEligibilityFor = Effect.fn("passport.eligibility")(function* (
  viewer: PassportViewer,
) {
  const enabled = yield* passportEnabled(viewer);

  if (!enabled) return { eligible: false };

  const subject = subjectOf(viewer);
  const verdict = yield* readCachedVerdict(subject);

  const eligible = yield* Option.match(verdict, {
    onNone: () => computeAndCache(subject).pipe(Effect.map(Option.isSome)),
    onSome: Effect.succeed,
  });

  return { eligible };
});
