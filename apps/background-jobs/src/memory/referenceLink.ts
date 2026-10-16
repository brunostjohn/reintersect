import {
  classifyReferenceUrl,
  connectorLinkOfTarget,
  integrationReferenceTargetOf,
  parseWebReferenceUrl,
} from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { Option } from "effect";

export type ExtractedReferenceForm = "link" | "chip" | "block";

const SHARE_ORIGINS: ReadonlyArray<string> = [shareUrl];

export interface ReferenceNodeIdentity {
  readonly provider: string;
  readonly identifier: string;
}

interface IntegrationReferenceAddress {
  readonly identifier: string;
  readonly url: string;
}

export const integrationReferenceLink = (address: IntegrationReferenceAddress) =>
  Option.map(Option.fromNullable(integrationReferenceTargetOf(address)), connectorLinkOfTarget);

interface ReferenceLinkOptions {
  readonly appOrigins: ReadonlyArray<string>;
  readonly form: ExtractedReferenceForm;
  readonly node?: ReferenceNodeIdentity;
  readonly url: string;
}

export const referenceLink = ({ appOrigins, form, node, url }: ReferenceLinkOptions) => {
  if (node?.provider === "integration") {
    return integrationReferenceLink({ identifier: node.identifier, url });
  }

  const classification = classifyReferenceUrl(url, {
    extraOrigins: appOrigins,
    shareOrigins: SHARE_ORIGINS,
  });

  if (classification._tag !== "skip") return Option.some(classification.link);
  if (form === "link" || classification.reason !== "media") return Option.none();

  return Option.map(Option.fromNullable(parseWebReferenceUrl(url)), connectorLinkOfTarget);
};
