import { PublicLinkKindSchema } from "@reintersect/effect/types/publicLink";
import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RevalidatePublicLinksDefinition = defineJob({
  id: "revalidate-public-links",
  payload: Schema.Struct({
    links: Schema.NonEmptyArray(
      Schema.Struct({ kind: PublicLinkKindSchema, token: Schema.String }),
    ),
  }),
});
