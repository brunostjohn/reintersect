import type { Hit } from "meilisearch";
import type { AppObjectSearchResult, PaletteAppsByInstall } from "./types";
import { Option, Schema } from "effect";
import { matchTokens, pickMatchedField } from "./snippet";
import { resultKey } from "./types";

const MeiliAppObject = Schema.Struct({
  id: Schema.String,
  installId: Schema.String,
  title: Schema.String,
  url: Schema.String,
  subtitle: Schema.optional(Schema.NullOr(Schema.String)),
  _formatted: Schema.optional(Schema.Struct({ body: Schema.optional(Schema.String) })),
});

type MeiliAppObjectHit = typeof MeiliAppObject.Type;

const SNIPPET_FIELDS = ["subtitle"] as const;

const snippetOf = (hit: Hit, object: MeiliAppObjectHit) => {
  const matched = pickMatchedField(hit, SNIPPET_FIELDS);
  const tokens = matched ? matchTokens(matched.text, matched.matches) : [];

  if (tokens.length > 0) return tokens;

  const excerpt = object._formatted?.body?.trim();

  return excerpt && hit._matchesPosition?.body
    ? [{ text: excerpt, highlighted: false }]
    : undefined;
};

export const toAppObject = (hit: Hit, apps: PaletteAppsByInstall) =>
  Schema.decodeUnknownOption(MeiliAppObject)(hit).pipe(
    Option.flatMap((object) =>
      Option.map(
        Option.fromNullable(apps.get(object.installId)),
        (app): AppObjectSearchResult => ({
          key: resultKey("appObject", object.id),
          kind: "appObject",
          id: object.id,
          title: object.title,
          context: app.name,
          url: object.url,
          subtitle: object.subtitle ?? null,
          appId: app.appId,
          appName: app.name,
          appIconAssetId: app.iconAssetId,
          meiliScore: hit._federation?.weightedRankingScore ?? hit._rankingScore,
          snippet: snippetOf(hit, object),
        }),
      ),
    ),
  );
