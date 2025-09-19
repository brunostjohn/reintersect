import { Novu } from "@novu/api";
import { Resource } from "sst";
import { HTTPClient, type HTTPClientOptions } from "@novu/api/lib/http";
import { startSpan } from "@sentry/opentelemetry";

export class NovuCustomHttpClient extends HTTPClient {
  constructor(options: HTTPClientOptions) {
    super(options);
  }

  async request(request: Request): Promise<Response> {
    return startSpan(
      { op: "http.client", name: `${request.method} ${request.url}` },
      async (span) => {
        span.setAttribute("http.request.method", request.method);
        span.setAttribute("server.address", request.url);
        span.setAttribute("server.port", request.url);
        span.setAttribute("external.service", "novu");

        const response = await super.request(request);

        span.setAttribute("http.response.status_code", response.status);
        span.setAttribute(
          "http.response_content_length",
          Number(response.headers.get("content-length"))
        );

        return response;
      }
    );
  }
}

export const novu = new Novu({
  secretKey: Resource.NOVU_SECRET_KEY.value,
  httpClient: new NovuCustomHttpClient({ fetcher: fetch }),
});
