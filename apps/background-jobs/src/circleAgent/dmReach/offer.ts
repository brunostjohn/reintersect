import type { DmReachOfferOptions } from "./types.ts";

export const dmReachOffered = ({ trigger, external, connected }: DmReachOfferOptions) =>
  trigger === "explicit" && !external && !connected;
