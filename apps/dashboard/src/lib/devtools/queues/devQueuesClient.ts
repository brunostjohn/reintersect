import { DevQueuesApi } from "@reintersect/backend/devClient";
import { makeDevApiClient } from "$lib/devtools/devApiClient";

export const devQueuesClient = makeDevApiClient(DevQueuesApi);
