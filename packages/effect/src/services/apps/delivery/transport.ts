import type { AppDeliveryBodyOptions, AppDeliveryContext, SendAppDeliveryOptions } from "./types";
import { FetchHttpClient, HttpClient } from "@effect/platform";
import { ReintersectAppDeliveryMetadataSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Context, Effect, Option, Schema } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { AppDispatchSigner } from "#services/apps/signing/dispatchSigner";
import { AppTokenIssuer } from "#services/apps/signing/tokenIssuer";
import { AppWebhookSigner, previewWebhookSecrets } from "#services/apps/signing/webhookSigner";
import { PinnedFetch } from "#services/linkFetch/pinnedFetch";
import { LinkDnsResolver } from "#services/linkFetch/ssrfGuard";
import { APP_DELIVERY_LOCALE, APP_DELIVERY_TIME_ZONE, APP_DELIVERY_USER_AGENT } from "./constants";
import { loadAppInstallConfig, loadAppWebhookSecrets } from "./context";
import { AppDeliveryTimeoutError, AppSigningKeyUnavailableError } from "./errors";
import { postAppDelivery, resolveSelfHostedEndpoint } from "./http";
import { openDeliveryDataSecrets } from "./installConfigSecrets";
import { AppDevRelay, AppHostedRoutes } from "./seams";
import { encodeAppDispatchTarget } from "./target";

const DELIVERY_METHOD = "POST";

const MANUAL_REDIRECT_REQUEST_INIT: globalThis.RequestInit = { redirect: "manual" };

interface SignedHeaders {
  readonly headers: Readonly<Record<string, string>>;
  readonly timestamp: string;
}

const runsHostedPreview = ({ app, version }: AppDeliveryContext) =>
  app.hosting === "Hosted" && version.status === "Preview" && version.bundleSha !== null;

export class AppDeliveryTransport extends Effect.Service<AppDeliveryTransport>()(
  "@reintersect/effect/AppDeliveryTransport",
  {
    dependencies: [
      LinkDnsResolver.Default,
      PinnedFetch.Default,
      AppWebhookSigner.Default,
      AppDispatchSigner.Default,
      AppTokenIssuer.Default,
      AppSecretsEncryption.Default,
    ],
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const client = yield* HttpClient.HttpClient;
      const resolver = yield* LinkDnsResolver;
      const pinned = yield* PinnedFetch;
      const webhookSigner = yield* AppWebhookSigner;
      const dispatchSigner = yield* AppDispatchSigner;
      const tokenIssuer = yield* AppTokenIssuer;
      const encryption = yield* AppSecretsEncryption;
      const devRelay = yield* AppDevRelay;
      const hostedRoutes = yield* AppHostedRoutes;

      const services = Context.make(PrismaService, db).pipe(
        Context.add(HttpClient.HttpClient, client),
        Context.add(LinkDnsResolver, resolver),
        Context.add(AppSecretsEncryption, encryption),
        Context.add(FetchHttpClient.RequestInit, MANUAL_REDIRECT_REQUEST_INIT),
      );

      const dispatchHosted = Effect.fn("appDeliveryTransport.dispatchHosted")(function* (
        options: SendAppDeliveryOptions,
        signed: SignedHeaders,
      ) {
        const route = yield* hostedRoutes.resolve(options.context);

        const url = new URL(route.url);
        const dispatchHeaders = dispatchSigner.dispatchHeaders({
          method: DELIVERY_METHOD,
          path: `${url.pathname}${url.search}`,
          webhookId: options.deliveryId,
          timestamp: signed.timestamp,
          target: encodeAppDispatchTarget(route.target),
        });

        return yield* postAppDelivery({
          url,
          headers: { ...signed.headers, ...dispatchHeaders },
          body: options.body,
        });
      });

      const route = Effect.fn("appDeliveryTransport.route")(function* (
        options: SendAppDeliveryOptions,
        signed: SignedHeaders,
      ) {
        const { app, install, version } = options.context;
        const localDevServer =
          install.kind === "DevMember" &&
          (app.hosting !== "Hosted" ||
            (version.status === "Preview" && version.bundleSha === null));

        if (localDevServer) {
          return yield* devRelay.deliver({
            installId: install.id,
            deliveryId: options.deliveryId,
            headers: signed.headers,
            body: options.body,
            timeout: options.timeout,
          });
        }

        if (app.hosting === "Hosted") return yield* dispatchHosted(options, signed);

        const { url, addresses } = yield* resolveSelfHostedEndpoint(app);

        return yield* postAppDelivery({ url, headers: signed.headers, body: options.body }).pipe(
          Effect.provideService(FetchHttpClient.Fetch, pinned.to(addresses)),
        );
      });

      return {
        body: Effect.fn("appDeliveryTransport.body")(function* (options: AppDeliveryBodyOptions) {
          const { app, install, version } = options.context;

          const installToken = yield* tokenIssuer.issueInstallToken({
            installId: install.id,
            appId: app.id,
            workspaceId: install.organizationId,
            scopes: install.scopes,
          });
          const config = yield* loadAppInstallConfig(install.id);
          const data = yield* openDeliveryDataSecrets({
            installId: install.id,
            data: options.data,
          });
          const metadata = yield* Schema.encode(ReintersectAppDeliveryMetadataSchema)({
            id: options.deliveryId,
            timestamp: options.occurredAt,
            app: { id: app.id, slug: app.slug, version: version.number },
            install: {
              id: install.id,
              workspaceId: install.organizationId,
              kind: install.kind === "DevMember" ? "dev" : "workspace",
              config: Option.getOrUndefined(config),
            },
            installToken,
            actor: Option.getOrUndefined(
              Option.map(options.actor, ({ memberId, name }) => ({ memberId, name })),
            ),
            locale: APP_DELIVERY_LOCALE,
            timeZone: options.actor.pipe(
              Option.flatMap(({ timeZone }) => Option.fromNullable(timeZone)),
              Option.getOrElse(() => APP_DELIVERY_TIME_ZONE),
            ),
          }).pipe(Effect.orDie);

          return JSON.stringify({ ...metadata, type: options.type, data });
        }, Effect.provide(services)),
        send: Effect.fn("appDeliveryTransport.send")(function* (options: SendAppDeliveryOptions) {
          const { app, install } = options.context;

          yield* Effect.annotateCurrentSpan({
            "app.id": app.id,
            "app.install_id": install.id,
            "app.delivery_id": options.deliveryId,
            "app.delivery_class": options.deliveryClass,
          });

          const secrets = yield* loadAppWebhookSecrets(app.id);
          const signed = yield* Effect.if(runsHostedPreview(options.context), {
            onTrue: () => previewWebhookSecrets(secrets),
            onFalse: () => Effect.succeed(secrets),
          }).pipe(
            Effect.flatMap((signingSecrets) =>
              webhookSigner.headers({
                secrets: signingSecrets,
                webhookId: options.deliveryId,
                body: options.body,
                deliveryClass: options.deliveryClass,
                installId: install.id,
              }),
            ),
            Effect.catchTag("AppWebhookSecretInvalidError", () =>
              Effect.fail(
                new AppSigningKeyUnavailableError({ appId: app.id, reason: "Unreadable" }),
              ),
            ),
          );

          return yield* route(options, {
            headers: {
              ...signed,
              "content-type": "application/json",
              "user-agent": APP_DELIVERY_USER_AGENT,
            },
            timestamp: signed["webhook-timestamp"],
          }).pipe(
            Effect.timeoutFail({
              duration: options.timeout,
              onTimeout: () =>
                new AppDeliveryTimeoutError({ deliveryClass: options.deliveryClass }),
            }),
          );
        }, Effect.provide(services)),
      };
    }),
  },
) {}
