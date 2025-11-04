import Elysia from "elysia";

export const proxies = new Elysia()
  // POSTHOG PROXY
  .all(
    "/events/*",
    async ({ request }) => {
      try {
        const API_HOST = "eu.i.posthog.com";
        const ASSET_HOST = "eu-assets.i.posthog.com";
        const url = new URL(request.url);
        const hostname =
          url.pathname.startsWith("/events/static/") || url.pathname.startsWith("/events/array/")
            ? ASSET_HOST
            : API_HOST;

        const newUrl = `https://${hostname}${`${url.pathname.replace("/events", "")}${url.search}`}`;

        const headers = new Headers(request.headers);
        headers.set("host", hostname);
        const response = await fetch(newUrl, {
          method: request.method,
          headers,
          body: request.body,
        });

        const newHeaders = new Headers(response.headers);
        newHeaders.delete("Access-Control-Allow-Origin");
        if (url.pathname.endsWith("config") || url.pathname.endsWith("config.js")) {
          newHeaders.delete("Content-Encoding");
        }

        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers: newHeaders,
        });
      } catch {
        return new Response("Internal Server Error", { status: 500 });
      }
    },
    { parse: () => 1, detail: { tags: ["Proxies"], summary: "Proxy Posthog events endpoint" } }
  )
  // SENTRY PROXY
  .all(
    "/envelope",
    async ({ request }) => {
      try {
        const headers = new Headers(request.headers);
        const body = await request.text();

        const remoteAddr = headers.get("Cf-Connecting-Ip") ?? headers.get("X-Forwarded-For");

        const parts = body.split("\n").map((part) => JSON.parse(part));
        const dsn = parts.find((part) => "dsn" in part && typeof part.dsn === "string")?.dsn;
        if (!dsn) {
          return new Response("No DSN found", { status: 400 });
        }

        const dsnParts = /https:\/\/(.*)@(.*)\/(.*)/.exec(dsn);
        if (!dsnParts) {
          return new Response("Invalid DSN", { status: 400 });
        }

        const dsnProjectId = dsnParts[3];
        const dsnReqUrl = dsnParts[2];
        // const dsnApiKey = dsnParts[1];

        const LEGIT_DOMAIN = "o4508829613686784.ingest.de.sentry.io";
        if (dsnReqUrl !== LEGIT_DOMAIN) {
          return new Response("Invalid DSN", { status: 400 });
        }

        const requestUrl = new URL(`https://${dsnReqUrl}/api/${dsnProjectId}/envelope/`);
        headers.set("host", requestUrl.host);
        headers.set("x-forwarded-for", remoteAddr ?? "");
        headers.set("content-type", "application/x-sentry-envelope");

        const response = await fetch(requestUrl, {
          method: "POST",
          headers,
          body,
        });

        const newHeaders = new Headers(response.headers);
        newHeaders.delete("Access-Control-Allow-Origin");

        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers: newHeaders,
        });
      } catch {
        return new Response("Internal Server Error", { status: 500 });
      }
    },
    { parse: () => 1, detail: { tags: ["Proxies"], summary: "Proxy Sentry envelope endpoint" } }
  );
