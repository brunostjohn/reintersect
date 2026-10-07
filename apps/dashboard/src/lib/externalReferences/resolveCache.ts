import {
  type ExternalReferenceDetails,
  type ExternalReferenceTarget,
  externalRefOfTarget,
} from "@reintersect/effect/schema";
import {
  Cache,
  Cause,
  Data,
  Duration,
  type Effect,
  Equal,
  Exit,
  Hash,
  Option,
  Predicate,
} from "effect";

const RESOLVE_CACHE_CAPACITY = 512;
const READY_RESOLVE_TTL = Duration.minutes(10);
const PENDING_RESOLVE_TTL = Duration.seconds(30);
const FAILED_RESOLVE_BACKOFF = Duration.seconds(5);

export class ResolveRequest extends Data.Class<{
  readonly orgId: string;
  readonly scope: string;
  readonly target: ExternalReferenceTarget;
}> {
  readonly cacheKey = JSON.stringify([this.scope, externalRefOfTarget(this.target)]);

  [Hash.symbol]() {
    return Hash.string(this.cacheKey);
  }

  [Equal.symbol](that: unknown) {
    return that instanceof ResolveRequest && this.cacheKey === that.cacheKey;
  }
}

const timeToLive = <E>(exit: Exit.Exit<ExternalReferenceDetails, E>) =>
  Exit.match(exit, {
    onFailure: (cause) =>
      Option.exists(Cause.failureOption(cause), Predicate.isTagged("ExternalReferenceRateLimited"))
        ? Duration.zero
        : FAILED_RESOLVE_BACKOFF,
    onSuccess: (details) =>
      details.provider === "web" && details.crawlStatus === "pending"
        ? PENDING_RESOLVE_TTL
        : READY_RESOLVE_TTL,
  });

export const makeResolveCache = <E, R>(
  lookup: (request: ResolveRequest) => Effect.Effect<ExternalReferenceDetails, E, R>,
) => Cache.makeWith({ capacity: RESOLVE_CACHE_CAPACITY, lookup, timeToLive });
