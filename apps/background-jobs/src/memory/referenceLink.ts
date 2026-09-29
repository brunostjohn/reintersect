import {
  classifyReferenceUrl,
  connectorLinkOfTarget,
  parseWebReferenceUrl,
} from "@reintersect/effect/schema";
import { Option } from "effect";

export type ExtractedReferenceForm = "link" | "chip" | "block";

interface ReferenceLinkOptions {
  readonly appOrigins: ReadonlyArray<string>;
  readonly form: ExtractedReferenceForm;
  readonly url: string;
}

export const referenceLink = ({ appOrigins, form, url }: ReferenceLinkOptions) => {
  const classification = classifyReferenceUrl(url, { extraOrigins: appOrigins });

  if (classification._tag !== "skip") return Option.some(classification.link);
  if (form === "link" || classification.reason !== "media") return Option.none();

  return Option.map(Option.fromNullable(parseWebReferenceUrl(url)), connectorLinkOfTarget);
};
