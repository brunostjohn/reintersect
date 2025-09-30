import { startSpan } from "@sentry/node";
import { Meilisearch } from "meilisearch";
import { Resource } from "sst";

export const getMeiliIndex = (indexName: string) => {
  if (process.env.RUNNING_IN_SST_DEV) {
    return meili.index(`${indexName}-local-dev`);
  }

  if (process.env.APP_STAGE === "production") {
    return meili.index(indexName);
  }

  return meili.index(`${indexName}-${process.env.APP_STAGE}`);
};

export const getMeiliIndexName = (indexName: string) => {
  if (process.env.RUNNING_IN_SST_DEV) {
    return `${indexName}-local-dev`;
  }
  if (process.env.APP_STAGE === "production") {
    return indexName;
  }
  return `${indexName}-${process.env.APP_STAGE}`;
};

export const meili = new Meilisearch({
  host: Resource.MEILISEARCH_URL.value,
  apiKey: Resource.MEILISEARCH_MASTER_KEY.value,
  httpClient: async (url, fetchOptions) => {
    return startSpan(
      { op: "http.client", name: `${fetchOptions?.method} ${url}` },
      async (span) => {
        if (url instanceof Request) {
          url = url.url;
        }

        if (typeof url === "string") {
          url = new URL(url);
        }

        span.setAttribute("http.request.method", fetchOptions?.method);
        span.setAttribute("server.address", url.toString());
        span.setAttribute("server.port", url.toString());
        span.setAttribute("external.service", "meilisearch");

        const response = await fetch(url, fetchOptions);
        span.setAttribute("http.response.status_code", response.status);
        span.setAttribute(
          "http.response_content_length",
          Number(response.headers.get("content-length"))
        );
        return response;
      }
    );
  },
});
