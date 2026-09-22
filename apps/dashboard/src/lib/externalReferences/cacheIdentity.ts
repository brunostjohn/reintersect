import type { ExternalReferenceDetails, ExternalReferenceTarget } from "@reintersect/effect/schema";
import { parseExternalReferenceUrl } from "@reintersect/effect/schema";

export const referenceQueryKey = (scope: string, target: ExternalReferenceTarget) => {
  if (target.provider === "github") {
    return [
      "externalReference",
      scope,
      target.provider,
      target.identifier,
      { url: target.url.split("#")[0] },
    ];
  }

  const parsed = target.url ? parseExternalReferenceUrl(target.url) : undefined;
  const workspace =
    parsed && parsed.identifier === target.identifier.toUpperCase()
      ? new URL(parsed.url).pathname.split("/")[1]
      : undefined;

  return [
    "externalReference",
    scope,
    target.provider,
    target.identifier.toUpperCase(),
    workspace ? { workspace } : { url: target.url ?? null },
  ];
};

export const referenceNavigationDetails = (
  details: ExternalReferenceDetails,
  target: ExternalReferenceTarget,
) => {
  const parsed = target.url ? parseExternalReferenceUrl(target.url) : undefined;

  return {
    ...details,
    url: `${details.url.split("#")[0]}${parsed ? new URL(parsed.url).hash : ""}`,
  };
};
