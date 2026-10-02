import type { Headers } from "@effect/platform";
import type { PreviewAuthorizeOptions, PreviewRenewal } from "#types";
import {
  PREVIEW_GRANT_REFRESH_MS,
  PREVIEW_REAUTHORIZE_MS,
  type PreviewAuthorizationResponse,
} from "@reintersect/effect/previewUrls";
import { Clock, Effect, Exit, Fiber, HashMap, Option, Ref, Runtime } from "effect";
import { PreviewControl } from "#control";
import { grantCookieValue, sessionCookieHeader } from "#cookies";
import {
  grantKeys,
  openGrant,
  type PreviewGrant,
  type PreviewGrantKeys,
  sealGrant,
  sessionHash,
  viewerKey,
} from "#grant";
import { ExecutionCtx, WorkerEnv } from "#platform";

export class PreviewKeyring extends Effect.Service<PreviewKeyring>()(
  "PreviewProxy/PreviewKeyring",
  {
    effect: Effect.gen(function* () {
      const derived = yield* Ref.make(HashMap.empty<string, PreviewGrantKeys>());

      return {
        keys: Effect.fn("preview.keyring.keys")(function* (serviceSecret: string) {
          const known = HashMap.get(yield* Ref.get(derived), serviceSecret);

          if (Option.isSome(known)) return known.value;

          const keys = yield* grantKeys(serviceSecret);

          yield* Ref.update(derived, HashMap.set(serviceSecret, keys));

          return keys;
        }),
      };
    }),
  },
) {}

export const previewViewer = Effect.fn("preview.viewer")(function* (
  headers: Headers.Headers,
  host: string,
) {
  const env = yield* WorkerEnv;
  const keyring = yield* PreviewKeyring;

  const keys = yield* keyring.keys(env.PREVIEW_PROXY_SERVICE_SECRET);
  const session = Option.liftPredicate(
    sessionCookieHeader(headers, env.PREVIEW_PROXY_AUTH_COOKIE_PREFIX),
    (cookie) => cookie !== "",
  );
  const sth = yield* Effect.transposeMapOption(session, sessionHash);
  const key = yield* Effect.transposeMapOption(sth, (hash) => viewerKey({ keys, host, sth: hash }));

  return { keys, session, sth, key };
});

interface ReadGrantOptions {
  readonly headers: Headers.Headers;
  readonly host: string;
  readonly keys: PreviewGrantKeys;
  readonly sth: Option.Option<string>;
  readonly now: number;
}

export const readGrant = Effect.fn("preview.grant.read")(function* ({
  headers,
  host,
  keys,
  sth,
  now,
}: ReadGrantOptions) {
  const env = yield* WorkerEnv;

  const value = grantCookieValue(headers, env.PREVIEW_PROXY_AUTH_COOKIE_PREFIX);

  if (Option.isNone(sth) || Option.isNone(value)) return Option.none<PreviewGrant>();

  const grant = yield* openGrant({ keys, value: value.value, host });

  return Option.filter(grant, (opened) => opened.sth === sth.value && opened.exp > now);
});

interface IssueGrantOptions {
  readonly keys: PreviewGrantKeys;
  readonly host: string;
  readonly sth: Option.Option<string>;
  readonly result: PreviewAuthorizationResponse;
}

export const issueGrant = Effect.fn("preview.grant.issue")(function* ({
  keys,
  host,
  sth,
  result,
}: IssueGrantOptions) {
  if (Option.isNone(sth) || result.status !== "authorized") return Option.none<string>();

  const now = yield* Clock.currentTimeMillis;
  const sealed = yield* sealGrant(keys, {
    v: 1,
    host,
    exp: now + PREVIEW_REAUTHORIZE_MS,
    sth: sth.value,
    target: result.target,
    redirectOrigins: result.redirectOrigins,
  });

  return Option.some(sealed);
});

interface StartRenewalOptions {
  readonly grant: PreviewGrant;
  readonly now: number;
  readonly publicUrl: URL;
  readonly session: Option.Option<string>;
}

export const startRenewal = Effect.fn("preview.grant.renew")(function* ({
  grant,
  now,
  publicUrl,
  session,
}: StartRenewalOptions) {
  const control = yield* PreviewControl;
  const context = yield* ExecutionCtx;
  const runtime = yield* Effect.runtime<never>();

  if (grant.exp - now > PREVIEW_GRANT_REFRESH_MS) return Option.none<PreviewRenewal>();

  const options: PreviewAuthorizeOptions = {
    publicUrl,
    origin: Option.none(),
    purpose: "request",
    session,
  };
  const settled = yield* control.settled(options);

  if (Option.isSome(settled)) return Option.some<PreviewRenewal>(Fiber.succeed(settled.value));

  const renewal = yield* Effect.forkDaemon(control.authorize(options));

  yield* Effect.sync(() =>
    context.waitUntil(Fiber.await(renewal).pipe(Runtime.runPromise(runtime))),
  );

  return Option.some<PreviewRenewal>(renewal);
});

interface CollectRenewalOptions {
  readonly renewal: Option.Option<PreviewRenewal>;
  readonly keys: PreviewGrantKeys;
  readonly host: string;
  readonly sth: Option.Option<string>;
}

export const collectRenewal = Effect.fn("preview.grant.collect")(function* ({
  renewal,
  keys,
  host,
  sth,
}: CollectRenewalOptions) {
  const polled = yield* Effect.transposeMapOption(renewal, (fiber) => Fiber.poll(fiber));
  const answer = Option.flatten(polled).pipe(
    Option.flatMap((exit) => (Exit.isSuccess(exit) ? Option.some(exit.value) : Option.none())),
  );

  if (Option.isNone(answer)) return Option.none<string>();

  return yield* issueGrant({ keys, host, sth, result: answer.value });
});
