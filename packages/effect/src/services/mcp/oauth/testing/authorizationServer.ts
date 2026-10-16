import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { generateKeyPairSync } from "node:crypto";
import { createServer } from "node:http";
import { Effect } from "effect";
// @ts-expect-error
import Provider from "oidc-provider";

const MEMBER_ACCOUNT_ID = "member-account";

const RESOURCE_SCOPES = ["read", "write"];

export interface StaticFixtureClient {
  readonly client_id: string;
  readonly client_secret: string;
  readonly redirect_uris: ReadonlyArray<string>;
}

export interface AuthorizationServerFixtureOptions {
  readonly cimd: boolean;
  readonly clientMetadataUrl: string;
  readonly clientMetadataDocument: unknown;
  readonly jwksUrl: string;
  readonly jwks: unknown;
  readonly staticClients?: ReadonlyArray<StaticFixtureClient>;
  readonly accessTokenTtlSeconds?: number;
}

const listen = (server: Server) =>
  new Promise<number>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
  });

const close = (server: Server) =>
  new Promise<void>((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });

const signingKey = () => ({
  ...generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ format: "jwk" }),
  kid: "fixture-as",
  alg: "RS256",
  use: "sig",
});

const startFixture = async (options: AuthorizationServerFixtureOptions) => {
  const server = createServer();
  const port = await listen(server);
  const issuer = `http://127.0.0.1:${port}`;
  const serverUrl = `${issuer}/mcp`;
  const grants: Array<string> = [];
  const documents = new Map<string, unknown>([
    [options.clientMetadataUrl, options.clientMetadataDocument],
    [options.jwksUrl, options.jwks],
  ]);

  const provider = new Provider(issuer, {
    jwks: { keys: [signingKey()] },
    clients: (options.staticClients ?? []).map((client) => ({
      ...client,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    })),
    fetch: async (url: string | URL, init: RequestInit) =>
      documents.has(String(url))
        ? Response.json(documents.get(String(url)), {
            headers: { "cache-control": "public, max-age=300" },
          })
        : fetch(url, init),
    features: {
      devInteractions: { enabled: false },
      registration: { enabled: true },
      revocation: { enabled: true },
      clientIdMetadataDocument: {
        enabled: options.cimd,
        ack: "draft-02",
        allowFetch: async () => true,
      },
      resourceIndicators: {
        enabled: true,
        defaultResource: async () => undefined,
        useGrantedResource: async () => true,
        getResourceServerInfo: (_ctx: unknown, indicator: string) => {
          if (indicator !== serverUrl) throw new Error("unknown resource");

          return {
            scope: RESOURCE_SCOPES.join(" "),
            audience: indicator,
            accessTokenTTL: options.accessTokenTtlSeconds ?? 3600,
            accessTokenFormat: "jwt",
            jwt: { sign: { alg: "RS256" } },
          };
        },
      },
    },
    scopes: ["openid", "offline_access"],
    pkce: { required: () => true },
    issueRefreshToken: async (
      _ctx: unknown,
      client: { grantTypeAllowed: (type: string) => boolean },
    ) => client.grantTypeAllowed("refresh_token"),
    rotateRefreshToken: true,
    interactions: {
      url: (_ctx: unknown, interaction: { uid: string }) => `/interaction/${interaction.uid}`,
    },
    findAccount: async (_ctx: unknown, sub: string) => ({
      accountId: sub,
      claims: async () => ({ sub }),
    }),
  });

  provider.on("grant.success", (ctx: { oidc: { params: { grant_type: string } } }) => {
    grants.push(ctx.oidc.params.grant_type);
  });

  const consent = async (req: IncomingMessage, res: ServerResponse) => {
    const details = await provider.interactionDetails(req, res);

    if (details.prompt.name === "login") {
      return provider.interactionFinished(
        req,
        res,
        { login: { accountId: MEMBER_ACCOUNT_ID } },
        { mergeWithLastSubmission: false },
      );
    }

    const grant = new provider.Grant({
      accountId: details.session.accountId,
      clientId: details.params.client_id,
    });
    const missingScopes = details.prompt.details.missingOIDCScope ?? [];
    const missingResourceScopes: Record<string, Array<string>> = details.prompt.details
      .missingResourceScopes ?? {};

    if (missingScopes.length > 0) grant.addOIDCScope(missingScopes.join(" "));

    for (const [indicator, scopes] of Object.entries(missingResourceScopes))
      grant.addResourceScope(indicator, scopes.join(" "));

    return provider.interactionFinished(
      req,
      res,
      { consent: { grantId: await grant.save() } },
      { mergeWithLastSubmission: true },
    );
  };

  const callback = provider.callback();

  server.on("request", (req: IncomingMessage, res: ServerResponse) => {
    const path = new URL(req.url ?? "/", issuer).pathname;

    if (path === "/.well-known/oauth-protected-resource/mcp") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          resource: serverUrl,
          authorization_servers: [issuer],
          scopes_supported: RESOURCE_SCOPES,
        }),
      );
      return;
    }

    if (path.startsWith("/interaction/")) {
      consent(req, res).catch((error: unknown) => {
        res.writeHead(500);
        res.end(String(error));
      });
      return;
    }

    callback(req, res);
  });

  return {
    fixture: {
      issuer,
      serverUrl,
      grants: () => [...grants],
    },
    stop: () => close(server),
  };
};

export const authorizationServerFixture = (options: AuthorizationServerFixtureOptions) =>
  Effect.acquireRelease(
    Effect.promise(() => startFixture(options)),
    ({ stop }) => Effect.promise(stop),
  ).pipe(Effect.map(({ fixture }) => fixture));

export const simulateConsent = (authorizationUrl: string, redirectUri: string) => {
  const cookies = new Map<string, string>();
  const visit = async (url: string, hops: number): Promise<URL> => {
    if (url.startsWith(redirectUri)) return new URL(url);
    if (hops === 0) throw new Error("too many redirects");

    const response = await fetch(url, {
      redirect: "manual",
      headers: { cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; ") },
    });

    for (const cookie of response.headers.getSetCookie()) {
      const [pair = ""] = cookie.split(";");
      const separator = pair.indexOf("=");

      cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }

    const location = response.headers.get("location");

    if (location === null) throw new Error(`consent stopped with ${response.status}`);

    return visit(new URL(location, url).href, hops - 1);
  };

  return visit(authorizationUrl, 12);
};
