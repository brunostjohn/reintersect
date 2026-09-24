import { DevCronsApi } from "@reintersect/backend/devClient";
import { makeDevApiClient } from "$lib/devtools/devApiClient";

export const devCronsClient = makeDevApiClient(DevCronsApi);
