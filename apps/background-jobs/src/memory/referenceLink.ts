import {
  classifyReferenceUrl,
  connectorLinkOfTarget,
  parseWebReferenceUrl,
} from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { Option } from "effect";

export type ExtractedReferenceForm = "link" | "chip" | "block";

const SHARE_ORIGINS: ReadonlyArray<string> = [shareUrl];

interface ReferenceLinkOptions {
  readonly appOrigins: ReadonlyArray<string>;
  readonly form: ExtractedReferenceForm;
  readonly url: string;
}

export const referenceLink = ({ appOrigins, form, url }: ReferenceLinkOptions) => {
  const classification = classifyReferenceUrl(url, {
    extraOrigins: appOrigins,
    shareOrigins: SHARE_ORIGINS,
  });

  if (classification._tag !== "skip") return Option.some(classification.link);
  if (form === "link" || classification.reason !== "media") return Option.none();

  return Option.map(Option.fromNullable(parseWebReferenceUrl(url)), connectorLinkOfTarget);
};
