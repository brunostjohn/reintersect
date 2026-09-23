import { Meilisearch } from "meilisearch";
import { MEILISEARCH_URL } from "$lib/constants";

export const getMeilisearchClient = (token: string) =>
  new Meilisearch({ host: MEILISEARCH_URL, apiKey: token });
