import type { ReferenceProviders } from "./types";
import { githubReferenceProvider } from "./github";
import { granolaReferenceProvider } from "./granola";
import { integrationReferenceProvider } from "./integration";
import { linearReferenceProvider } from "./linear";
import { reintersectReferenceProvider } from "./reintersect";
import { webReferenceProvider } from "./web";

export type * from "./types";

export const referenceProviders: ReferenceProviders = {
  github: githubReferenceProvider,
  granola: granolaReferenceProvider,
  linear: linearReferenceProvider,
  web: webReferenceProvider,
  reintersect: reintersectReferenceProvider,
  integration: integrationReferenceProvider,
};
