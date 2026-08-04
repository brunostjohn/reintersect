import { startSpan } from "@sentry/opentelemetry";
import { IntercomClient } from "intercom-client";
import { type Fetcher, fetcherImpl } from "intercom-client/core/fetcher/Fetcher";
import { env } from "#env";

export const intercom = new IntercomClient({
  token: env.INTERCOM_API_SECRET,
  fetcher: async <R = unknown>(args: Fetcher.Args) => {
    const url = new URL(args.url);

    return await startSpan({ op: "http.client", name: `${args.method} intercom` }, async (span) => {
      span.setAttribute("http.request.method", args.method);
      span.setAttributes({
        "external.service": "intercom",
        "server.address": url.hostname,
        ...(url.port ? { "server.port": Number(url.port) } : {}),
      });

      const resp = await fetcherImpl<R>(args);

      span.setAttribute("http.response.status_code", resp.ok ? 200 : 500);

      return resp;
    });
  },
});
