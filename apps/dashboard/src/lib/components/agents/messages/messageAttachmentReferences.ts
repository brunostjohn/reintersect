import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { Array, pipe } from "effect";

const INLINE_ATTACHMENT_ID =
  /<(?:FileDownload\b[^>]*?\battachmentId|Video\b[^>]*?\bassetId)="([^"]+)"/gu;

export const referencedAttachmentIds = (parts: AgentUIMessage["parts"]): ReadonlySet<string> =>
  new Set(
    pipe(
      parts,
      Array.filter((part) => part.type === "text"),
      Array.flatMap((part) =>
        [...part.text.matchAll(INLINE_ATTACHMENT_ID)].flatMap((match) =>
          match[1] === undefined ? [] : [match[1]],
        ),
      ),
    ),
  );
