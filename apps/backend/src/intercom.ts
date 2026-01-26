import { IntercomClient } from "intercom-client";
import { fetcherImpl, type Fetcher } from "intercom-client/core/fetcher/Fetcher";
import { getResourceValue } from "@/utils";
import { startSpan } from "@sentry/opentelemetry";

export const intercom = new IntercomClient({
  token: getResourceValue("INTERCOM_API_SECRET"),
  fetcher: async <R = unknown>(args: Fetcher.Args) => {
    return startSpan({ op: "http.client", name: `${args.method} ${args.url}` }, async (span) => {
      span.setAttribute("http.request.method", args.method);
      span.setAttribute("server.address", args.url);
      span.setAttribute("external.service", "intercom");

      const resp = await fetcherImpl<R>(args);

      span.setAttribute("http.response.status_code", resp.ok ? 200 : 500);

      return resp;
    });
  },
});
