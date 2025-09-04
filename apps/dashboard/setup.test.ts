import { EdenClient, httpLink } from "@ap0nia/eden";
import { API_URL } from "$lib/constants";
import SuperJSON from "superjson";
import { eden, queries } from "$lib";
import type { App } from "@reintersect/backend";

const edenClient = new EdenClient<App>({
  links: [
    httpLink({
      endpoint: `${API_URL}/batch`,
      transformer: SuperJSON,
      types: false,
      stream: true,
      fetcher: (url, options) => fetch(url, { ...options, credentials: "include" }),
    }),
  ],
});

eden.treaty.client = edenClient;
queries.treaty.client = edenClient;
