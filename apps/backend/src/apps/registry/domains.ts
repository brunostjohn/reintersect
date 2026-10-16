import type { AddAppDomainPayload, AppDomainPayload } from "./schemas";
import { publicSuffixList } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import {
  generateAppDomainToken,
  isReservedAppDomain,
  verifyAppDomain,
} from "@reintersect/effect/services";
import { Array, Effect, Either, Option } from "effect";
import { dbFailure, loadManagedApp } from "./access";
import { APP_DOMAIN_SELECT, toAppDomain } from "./dto";
import {
  AppDomainLookupFailedError,
  AppDomainNotAllowedError,
  AppDomainNotFoundError,
  AppRegistryLimitError,
} from "./errors";
import { scheduleDomainVerification } from "./verification";

const APP_DOMAINS_MAX = 20;

const loadAppDomain = Effect.fn("apps.loadDomain")(function* ({
  appId,
  domainId,
}: typeof AppDomainPayload.Type) {
  const db = yield* PrismaService;

  return yield* db.appDomain
    .findFirst({ where: { id: domainId, appId }, select: APP_DOMAIN_SELECT })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the domain")),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new AppDomainNotFoundError({ domainId })),
      ),
    );
});

export const addAppDomain = Effect.fn("apps.addDomain")(function* ({
  appId,
  domain,
}: typeof AddAppDomainPayload.Type) {
  const db = yield* PrismaService;

  yield* loadManagedApp({ appId });

  if (publicSuffixList.isPublicSuffix(domain)) {
    return yield* new AppDomainNotAllowedError({ domain, reason: "public-suffix" });
  }

  if (isReservedAppDomain(domain)) {
    return yield* new AppDomainNotAllowedError({ domain, reason: "reserved" });
  }

  const claims = yield* db.appDomain
    .findMany({ where: { appId }, select: { domain: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load domains")));

  if (Array.some(claims, (claim) => claim.domain === domain)) {
    return yield* new AppDomainNotAllowedError({ domain, reason: "duplicate" });
  }

  if (claims.length >= APP_DOMAINS_MAX) {
    return yield* new AppRegistryLimitError({ resource: "domains", limit: APP_DOMAINS_MAX });
  }

  const token = yield* generateAppDomainToken;
  const created = yield* db.appDomain
    .create({ data: { appId, domain, method: "DnsTxt", token }, select: APP_DOMAIN_SELECT })
    .pipe(
      Effect.asSome,
      Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeedNone),
      Effect.mapError(dbFailure("Failed to add the domain")),
    );

  if (Option.isNone(created)) {
    return yield* new AppDomainNotAllowedError({ domain, reason: "duplicate" });
  }

  yield* scheduleDomainVerification(created.value.id);

  return toAppDomain(created.value);
});

export const verifyAppDomainNow = Effect.fn("apps.verifyDomain")(function* (
  payload: typeof AppDomainPayload.Type,
) {
  yield* loadManagedApp({ appId: payload.appId });

  const domain = yield* loadAppDomain(payload);
  const checked = yield* verifyAppDomain(payload.domainId).pipe(
    Effect.map(Either.right),
    Effect.catchTag("AppDomainLookupError", () =>
      Effect.succeed(Either.left(new AppDomainLookupFailedError({ domain: domain.domain }))),
    ),
    Effect.mapError(dbFailure("Failed to record the domain check")),
    Effect.flatten,
  );

  return yield* Option.match(checked, {
    onNone: () => Effect.fail(new AppDomainNotFoundError({ domainId: payload.domainId })),
    onSome: (state) => Effect.succeed(toAppDomain({ ...domain, ...state })),
  });
});

export const removeAppDomain = Effect.fn("apps.removeDomain")(function* ({
  appId,
  domainId,
}: typeof AppDomainPayload.Type) {
  const db = yield* PrismaService;

  yield* loadManagedApp({ appId });

  const { count } = yield* db.appDomain
    .deleteMany({ where: { id: domainId, appId } })
    .pipe(Effect.mapError(dbFailure("Failed to remove the domain")));

  if (count === 0) return yield* new AppDomainNotFoundError({ domainId });
});
