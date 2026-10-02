import type { TranscriptItemPreview } from "@reintersect/database/agentTranscript";
import type { AllParts, ChainPart, PartByType } from "$lib/components/agents/parts/types";
import {
  isChainPart as isTranscriptChainPart,
  isErrorPart as isTranscriptErrorPart,
} from "@reintersect/database/agentTranscript";
import { Array, Option, Schema } from "effect";
import {
  getCodingToolPart,
  getFileChangeOutput,
} from "$lib/components/agents/parts/codingActivity";

const PreviewChanges = Schema.Struct({
  output: Schema.Struct({
    changes: Schema.Array(
      Schema.Struct({
        path: Schema.String,
        status: Schema.String,
        previousPath: Schema.optional(Schema.String),
      }),
    ),
  }),
});

interface ChangeIdentity {
  path: string;
  status: string;
  previousPath?: string;
}

const changeKey = ({ path, status, previousPath }: ChangeIdentity) =>
  [status, previousPath ?? "", path].join("\0");

export const isErrorPart = (part: AllParts): part is PartByType<"data-agentError"> =>
  isTranscriptErrorPart(part);

export const isChainPart = (part: AllParts): part is ChainPart => isTranscriptChainPart(part);

export const trimToPreviewChanges = (part: ChainPart, preview: TranscriptItemPreview) => {
  const codingPart = getCodingToolPart(part);
  const output = codingPart === undefined ? undefined : getFileChangeOutput(codingPart);
  const kept = Option.map(Schema.decodeUnknownOption(PreviewChanges)(preview), (decoded) =>
    Array.map(decoded.output.changes, changeKey),
  );

  if (output === undefined || Option.isNone(kept)) return part;
  if (kept.value.length >= output.changes.length) return part;

  const [, changes] = Array.mapAccum(output.changes, kept.value, (remaining, change) => {
    const index = remaining.indexOf(changeKey(change));

    return index === -1
      ? [remaining, Option.none()]
      : [Array.remove(remaining, index), Option.some(change)];
  });

  return { ...part, output: { ...output, changes: Array.getSomes(changes) } } as ChainPart;
};
