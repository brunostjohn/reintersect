import { scrubSecretShapes } from "@reintersect/agent-memory";
import { neutralizeSystemMetadataSentinel, redactSecrets } from "@reintersect/effect/utils";

export const safeText = (text: string) =>
  neutralizeSystemMetadataSentinel(scrubSecretShapes(redactSecrets(text, []))).trim();
