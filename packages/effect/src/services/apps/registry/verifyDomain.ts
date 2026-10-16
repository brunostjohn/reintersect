import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { appDomainChallengeMet } from "./domains";

const DOMAIN_STATE_SELECT = { id: true, verifiedAt: true, lastCheckedAt: true } as const;

export const verifyAppDomain = Effect.fn("appRegistry.verifyDomain")(function* (domainId: string) {
  const db = yield* PrismaService;

  const found = yield* db.appDomain
    .findUnique({
      where: { id: domainId },
      select: { ...DOMAIN_STATE_SELECT, domain: true, token: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return Option.none();

  const { domain, token, ...state } = found.value;

  if (state.verifiedAt !== null) return Option.some(state);

  const met = yield* appDomainChallengeMet({ domain, token });
  const checkedAt = new Date(yield* Clock.currentTimeMillis);

  const updated = yield* db.appDomain.update({
    where: { id: domainId },
    data: { lastCheckedAt: checkedAt, verifiedAt: met ? checkedAt : null },
    select: DOMAIN_STATE_SELECT,
  });

  return Option.some(updated);
});
