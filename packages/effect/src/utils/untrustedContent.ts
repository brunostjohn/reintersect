import type { UntrustedContentOptions } from "@reintersect/database/agentTranscript";
import { escapeUntrustedMarkup, untrustedFence } from "@reintersect/database/agentTranscript";
import { Equal, Option, Predicate, Schema, Utils } from "effect";
import { neutralizeSystemMetadataSentinel } from "./systemMetadata";

export {
  type UntrustedContentOptions,
  untrustedContentText,
  untrustedNotice,
} from "@reintersect/database/agentTranscript";

const ParsedJson = Schema.parseJson();

export const untrustedText = (text: string) =>
  escapeUntrustedMarkup(neutralizeSystemMetadataSentinel(text));

export const untrustedContent = ({ source, text }: UntrustedContentOptions) =>
  untrustedFence({ source, text: neutralizeSystemMetadataSentinel(text) });

export interface MirroredStructuredContentOptions {
  readonly text: unknown;
  readonly structured: unknown;
}

export interface UntrustedStructuredContentOptions extends MirroredStructuredContentOptions {
  readonly source: string;
}

export const mirrorsStructuredContent = ({ text, structured }: MirroredStructuredContentOptions) =>
  Option.exists(Schema.decodeUnknownOption(ParsedJson)(text), (parsed) =>
    Utils.structuralRegion(() => Equal.equals(parsed, structured)),
  );

export const untrustedStructuredContent = (options: UntrustedStructuredContentOptions) =>
  Option.map(
    Option.liftPredicate(options, Predicate.not(mirrorsStructuredContent)),
    ({ source, structured }) => untrustedContent({ source, text: JSON.stringify(structured) }),
  );
