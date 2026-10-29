// i18n-ignore-file: story fixture content standing in for a moment's source
import { Match, Option, Schema } from "effect";

const REFERENCE_TEAM = { id: "team-story", slug: "product", name: "Product", emoji: "🧭" };

const ReferenceArgs = Schema.Struct({
  postId: Schema.optional(Schema.String),
  callId: Schema.optional(Schema.String),
  ref: Schema.optional(Schema.String),
});

const decodeReferenceArgs = Schema.decodeUnknownOption(ReferenceArgs);

interface TimelineMomentReferenceOptions {
  readonly queryName: string | undefined;
  readonly args: unknown;
}

export const timelineMomentReference = ({ queryName, args }: TimelineMomentReferenceOptions) =>
  Option.flatMap(decodeReferenceArgs(args), ({ postId, callId, ref }) =>
    Match.value(queryName).pipe(
      Match.when("posts.reference", () =>
        Option.map(Option.fromNullable(postId), (id) => ({ id, team: REFERENCE_TEAM })),
      ),
      Match.when("citations.citedSource", () =>
        Option.map(Option.fromNullable(ref), (id) => ({ id: `${id}-post`, team: REFERENCE_TEAM })),
      ),
      Match.when("calls.reference", () =>
        Option.map(Option.fromNullable(callId), (id) => ({
          id,
          post: { id: `${id}-post` },
          team: REFERENCE_TEAM,
        })),
      ),
      Match.orElse(() => Option.none()),
    ),
  );
