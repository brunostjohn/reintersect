import { createHmac } from "node:crypto";
import { ANCHOR_ID_LENGTH } from "@reintersect/story-doc";

interface AnchorIdForOptions {
  readonly salt: string;
  readonly sigHash: string;
}

export const anchorIdFor =
  ({ salt, sigHash }: AnchorIdForOptions) =>
  (regionKey: string) =>
    createHmac("sha256", salt)
      .update(`${sigHash}:${regionKey}`)
      .digest("base64url")
      .slice(0, ANCHOR_ID_LENGTH);
