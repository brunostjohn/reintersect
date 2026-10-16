import { Array, Effect, Option } from "effect";
import { Composio } from "#services/composio/service";

const OWNED_AUTH_SCHEME = "BEARER_TOKEN";

const OWNED_BEARER_TOOLKITS: ReadonlyArray<string> = ["github", "linear"];

export const resolveConnectAuthConfigId = Effect.fn("composio.resolveConnectAuthConfig")(function* (
  toolkit: string,
) {
  const composio = yield* Composio;

  const { items } = yield* composio.authConfigs.list({ toolkit });
  const slug = toolkit.toLowerCase();
  const ownedBearer = Array.contains(OWNED_BEARER_TOOLKITS, slug);
  const existing = Array.findFirst(
    items,
    (config) =>
      config.status === "ENABLED" &&
      config.toolkit.slug.toLowerCase() === slug &&
      !(ownedBearer && config.authScheme === OWNED_AUTH_SCHEME),
  );

  yield* Effect.annotateCurrentSpan({
    "composio.toolkit": toolkit,
    "composio.auth_config_reused": Option.isSome(existing),
  });

  if (Option.isSome(existing)) return existing.value.id;

  const created = yield* composio.authConfigs.create(toolkit, {
    type: "use_composio_managed_auth",
  });

  return created.id;
});

export interface LinkToolkitAccountOptions {
  readonly userId: string;
  readonly toolkit: string;
  readonly callbackUrl?: string;
}

export const linkToolkitAccount = Effect.fn("composio.linkToolkitAccount")(function* ({
  userId,
  toolkit,
  callbackUrl,
}: LinkToolkitAccountOptions) {
  const composio = yield* Composio;

  const authConfigId = yield* resolveConnectAuthConfigId(toolkit);

  return yield* composio.connectedAccounts.link({
    userId,
    authConfigId,
    options: { allowMultiple: true, ...(callbackUrl === undefined ? {} : { callbackUrl }) },
  });
});
