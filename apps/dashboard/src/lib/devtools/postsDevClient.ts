import { DevPostsApi } from "@reintersect/backend/devClient";
import { makeDevApiClient } from "$lib/devtools/devApiClient";

export const devPostsClient = makeDevApiClient(DevPostsApi);
