import { timingSafeEqual } from "node:crypto";
import { Config, Effect, Redacted } from "effect";

export const previewConfiguration = Config.all({
  root: Config.string("PREVIEW_PROXY_ROOT").pipe(Config.withDefault("")),
  publicPort: Config.string("PREVIEW_PROXY_PUBLIC_PORT").pipe(Config.withDefault("")),
  serviceSecret: Config.redacted("PREVIEW_PROXY_SERVICE_SECRET").pipe(
    Config.withDefault(Redacted.make("")),
  ),
});

export const previewServiceAuthorized = Effect.fn("preview.serviceAuthorized")(function* (
  authorization: string | undefined,
) {
  const configuration = yield* previewConfiguration;

  const secret = Redacted.value(configuration.serviceSecret);
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authorization ?? "");

  return (
    secret.length > 0 && expected.length === actual.length && timingSafeEqual(expected, actual)
  );
});
