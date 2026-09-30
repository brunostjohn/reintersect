import { classifyReferenceUrl } from "@reintersect/effect/schema/referenceUrls";
import { ExternalReferenceAttrsSchema } from "@reintersect/tiptap/isomorphic";
import { Option, pipe, Schema } from "effect";
import { DASHBOARD_URL } from "$lib/constants";

const REINTERSECT_REF_PREFIX = "reintersect:";

const absoluteUrl = Option.liftThrowable(
  (permalink: string) => new URL(permalink, DASHBOARD_URL).href,
);

const decodeAttrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema);

const reintersectLinkLandingOn = (url: string) => {
  const classified = classifyReferenceUrl(url, { extraOrigins: [DASHBOARD_URL] });

  return classified._tag === "reintersect" && classified.link.url === url
    ? Option.some(classified.link)
    : Option.none();
};

export const referenceAttrsForPermalink = (permalink: string) =>
  pipe(
    absoluteUrl(permalink),
    Option.flatMap(reintersectLinkLandingOn),
    Option.flatMap(({ externalRef, url }) =>
      decodeAttrs({
        provider: "reintersect",
        identifier: externalRef.slice(REINTERSECT_REF_PREFIX.length),
        url,
        title: null,
      }),
    ),
  );
