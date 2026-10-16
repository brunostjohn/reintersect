import type { PlaygroundProps } from "./playgroundQueries";
import { PreviewIntegrationBlockPayload } from "@reintersect/backend/client";
import { Either, pipe, Schema } from "effect";
import { fixturePropsOf } from "$lib/components/editor/adapters/integrationJsonSchema";

export type PlaygroundDraftProblem = "syntax" | "notObject";

export interface PlaygroundAppliedProps {
  readonly json: string;
  readonly props: PlaygroundProps;
}

export interface PlaygroundFixture {
  readonly draft: string;
  readonly complete: boolean;
}

const decodeJson = Schema.decodeUnknownEither(Schema.parseJson());

const decodeProps = Schema.decodeUnknownEither(PreviewIntegrationBlockPayload.fields.props);

export const parsePlaygroundProps = (draft: string) =>
  pipe(
    decodeJson(draft),
    Either.mapLeft((): PlaygroundDraftProblem => "syntax"),
    Either.flatMap((json) =>
      Either.mapLeft(decodeProps(json), (): PlaygroundDraftProblem => "notObject"),
    ),
    Either.map((props) => ({ props, json: JSON.stringify(props) })),
  );

export const playgroundFixtureOf = (schema: unknown) => {
  const fixture = fixturePropsOf(schema);

  return { draft: JSON.stringify(fixture.props, null, 2), complete: fixture.complete };
};
