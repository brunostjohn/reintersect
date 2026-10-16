import { createHash } from "node:crypto";
import { canonicalJsonText } from "./canonicalJson";

export const toolArgumentsDigest = (input: unknown) =>
  createHash("sha256").update(canonicalJsonText(input)).digest("hex");
