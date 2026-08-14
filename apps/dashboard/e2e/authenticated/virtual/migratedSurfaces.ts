import { FRENS_FEED_URL } from "$e2e/fixtures/virtualLists";

export interface MigratedSurface {
  name: string;
  url: string;
}

export const MIGRATED_SURFACES: readonly MigratedSurface[] = [
  { name: "notifications", url: "/" },
  { name: "circle feed", url: FRENS_FEED_URL },
];
