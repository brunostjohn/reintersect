import { PrismaService } from "@reintersect/database";
import { isPublicEmailDomain, normalizeEmailDomain } from "@reintersect/effect/workspaceAccess";
import { DateTime, Effect, Either, Match, Option, pipe, String } from "effect";
import { DbError } from "#errors/index";
import { DomainAlreadyClaimed, DomainMismatch, DomainNotClaimable } from "#workspaceDomains/errors";

const INVALID_MESSAGE = "That does not look like an email domain.";
const PUBLIC_MESSAGE = "Public email domains cannot be claimed.";
const MISMATCH_MESSAGE = "The domain has to match the domain of your own email address.";
const TAKEN_MESSAGE = "That domain is already claimed.";
const UNCLAIMED_MESSAGE = "This workspace has not claimed a domain yet.";
const LOOKUP_FAILURE_MESSAGE = "Failed to look up the domain.";
const WRITE_FAILURE_MESSAGE = "Failed to save the domain.";

type LocalReason = "invalid" | "public" | "mismatch";

interface LocalRejection {
  readonly domain: string;
  readonly reason: LocalReason;
}

interface DomainClaimInput {
  readonly domain: string;
  readonly ownerEmail: string;
}

interface DomainClaimPreview {
  readonly domain: string;
  readonly claimable: boolean;
  readonly reason: LocalReason | "claimed" | null;
}

interface AutoJoinWorkspaceSummary {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly logo: string | null;
  readonly imageTransformedAt: Date | null;
}

const toPreview = (domain: string, reason: DomainClaimPreview["reason"]): DomainClaimPreview => ({
  domain,
  claimable: reason === null,
  reason,
});

const checkLocally = (input: DomainClaimInput) =>
  pipe(
    normalizeEmailDomain(input.domain),
    Either.fromOption(
      (): LocalRejection => ({
        domain: pipe(input.domain, String.trim, String.toLowerCase),
        reason: "invalid",
      }),
    ),
    Either.filterOrLeft(
      (domain) => !isPublicEmailDomain(domain),
      (domain): LocalRejection => ({ domain, reason: "public" }),
    ),
    Either.filterOrLeft(
      (domain) => Option.contains(normalizeEmailDomain(input.ownerEmail), domain),
      (domain): LocalRejection => ({ domain, reason: "mismatch" }),
    ),
  );

const failLocally = ({ domain, reason }: LocalRejection) =>
  Match.value(reason).pipe(
    Match.when("invalid", () =>
      Effect.fail(new DomainNotClaimable({ domain, reason: "invalid", message: INVALID_MESSAGE })),
    ),
    Match.when("public", () =>
      Effect.fail(new DomainNotClaimable({ domain, reason: "public", message: PUBLIC_MESSAGE })),
    ),
    Match.when("mismatch", () =>
      Effect.fail(new DomainMismatch({ domain, message: MISMATCH_MESSAGE })),
    ),
    Match.exhaustive,
  );

export const previewDomainClaim = Effect.fn("workspaceDomains.previewDomainClaim")(function* (
  options: DomainClaimInput,
) {
  const db = yield* PrismaService;

  return yield* Either.match(checkLocally(options), {
    onLeft: (rejection) => Effect.succeed(toPreview(rejection.domain, rejection.reason)),
    onRight: (domain) =>
      db.organization.findFirst({ where: { emailDomain: domain }, select: { id: true } }).pipe(
        Effect.mapError(() => new DbError({ message: LOOKUP_FAILURE_MESSAGE })),
        Effect.map((existing) =>
          pipe(
            Option.fromNullable(existing),
            Option.match({
              onNone: () => toPreview(domain, null),
              onSome: () => toPreview(domain, "claimed"),
            }),
          ),
        ),
      ),
  });
});

interface ClaimDomainOptions extends DomainClaimInput {
  readonly organizationId: string;
  readonly autoJoin: boolean;
}

export const claimDomain = Effect.fn("workspaceDomains.claimDomain")(function* (
  options: ClaimDomainOptions,
) {
  const db = yield* PrismaService;
  const now = yield* DateTime.now;

  const domain = yield* Either.match(checkLocally(options), {
    onLeft: failLocally,
    onRight: (claimable: string) => Effect.succeed(claimable),
  });

  const taken = new DomainAlreadyClaimed({ domain, message: TAKEN_MESSAGE });

  const existing = yield* db.organization
    .findFirst({
      where: { emailDomain: domain, id: { not: options.organizationId } },
      select: { id: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: LOOKUP_FAILURE_MESSAGE })));

  yield* pipe(
    Option.fromNullable(existing),
    Option.match({ onNone: () => Effect.void, onSome: () => Effect.fail(taken) }),
  );

  const conflict = yield* db.organization
    .update({
      where: { id: options.organizationId },
      data: {
        emailDomain: domain,
        letUsersJoinByDomain: options.autoJoin,
        emailDomainClaimedAt: DateTime.toDateUtc(now),
      },
      select: { id: true },
    })
    .pipe(
      Effect.as(Option.none<DomainAlreadyClaimed>()),
      Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeedSome(taken)),
      Effect.mapError(() => new DbError({ message: WRITE_FAILURE_MESSAGE })),
    );

  yield* Option.match(conflict, {
    onNone: () => Effect.void,
    onSome: (error) => Effect.fail(error),
  });

  return { domain };
});

export const releaseDomain = Effect.fn("workspaceDomains.releaseDomain")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const current = yield* db.organization
    .findUnique({ where: { id: organizationId }, select: { emailDomain: true } })
    .pipe(Effect.mapError(() => new DbError({ message: LOOKUP_FAILURE_MESSAGE })));

  yield* db.organization
    .update({
      where: { id: organizationId },
      data: { emailDomain: null, letUsersJoinByDomain: false, emailDomainClaimedAt: null },
      select: { id: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: WRITE_FAILURE_MESSAGE })));

  return pipe(
    Option.fromNullable(current),
    Option.flatMapNullable((organization) => organization.emailDomain),
  );
});

interface SetDomainAutoJoinOptions {
  readonly organizationId: string;
  readonly enabled: boolean;
}

export const setDomainAutoJoin = Effect.fn("workspaceDomains.setDomainAutoJoin")(function* (
  options: SetDomainAutoJoinOptions,
) {
  const db = yield* PrismaService;

  const current = yield* db.organization
    .findUnique({ where: { id: options.organizationId }, select: { emailDomain: true } })
    .pipe(Effect.mapError(() => new DbError({ message: LOOKUP_FAILURE_MESSAGE })));

  const domain = yield* pipe(
    Option.fromNullable(current),
    Option.flatMapNullable((organization) => organization.emailDomain),
    Option.match({
      onNone: () =>
        Effect.fail(
          new DomainNotClaimable({
            domain: "",
            reason: "unclaimed",
            message: UNCLAIMED_MESSAGE,
          }),
        ),
      onSome: (claimed: string) => Effect.succeed(claimed),
    }),
  );

  yield* db.organization
    .update({
      where: { id: options.organizationId },
      data: { letUsersJoinByDomain: options.enabled },
      select: { id: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: WRITE_FAILURE_MESSAGE })));

  return { domain, enabled: options.enabled };
});

export const findAutoJoinWorkspaceForEmail = Effect.fn(
  "workspaceDomains.findAutoJoinWorkspaceForEmail",
)(function* (email: string) {
  const db = yield* PrismaService;

  const claimable = normalizeEmailDomain(email).pipe(
    Option.filter((domain) => !isPublicEmailDomain(domain)),
  );

  return yield* Option.match(claimable, {
    onNone: () => Effect.succeed(Option.none<AutoJoinWorkspaceSummary>()),
    onSome: (domain) =>
      db.organization
        .findFirst({
          where: { emailDomain: domain, letUsersJoinByDomain: true },
          select: { id: true, name: true, slug: true, logo: true, imageTransformedAt: true },
        })
        .pipe(
          Effect.mapError(() => new DbError({ message: LOOKUP_FAILURE_MESSAGE })),
          Effect.map((workspace) =>
            pipe(
              Option.fromNullable(workspace),
              Option.flatMap(({ slug, ...rest }) =>
                Option.map(Option.fromNullable(slug), (claimed) => ({ ...rest, slug: claimed })),
              ),
            ),
          ),
        ),
  });
});
