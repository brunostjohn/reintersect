import { Array, Effect, Option } from "effect";
import { LinearEmojiMutationSchema, LinearEmojisSchema } from "#schema/integrations";
import { graphqlRejected } from "#services/integrations/adapters/utils";
import { linearGraphqlData } from "#services/workspaceIntegrations/adapters/linear/app";

const LINEAR_EMOJIS_QUERY = "query { emojis(first: 250) { nodes { id name url } } }";

const LINEAR_EMOJI_CREATE_MUTATION =
  "mutation($name: String!, $url: String!) { emojiCreate(input: { name: $name, url: $url }) { success emoji { id name url } } }";

export interface ReadLinearEmojiOptions {
  readonly accessToken: string;
  readonly name: string;
}

export const readLinearEmoji = Effect.fn("workspaceIntegrations.linearApp.readEmoji")(function* ({
  accessToken,
  name,
}: ReadLinearEmojiOptions) {
  const { emojis } = yield* linearGraphqlData(LinearEmojisSchema, "emojis", accessToken, {
    query: LINEAR_EMOJIS_QUERY,
  });

  return Array.findFirst(emojis.nodes, (emoji) => emoji.name === name);
});

export interface CreateLinearEmojiOptions {
  readonly accessToken: string;
  readonly name: string;
  readonly url: string;
}

export const createLinearEmoji = Effect.fn("workspaceIntegrations.linearApp.createEmoji")(
  function* ({ accessToken, name, url }: CreateLinearEmojiOptions) {
    const data = yield* linearGraphqlData(LinearEmojiMutationSchema, "emojiCreate", accessToken, {
      query: LINEAR_EMOJI_CREATE_MUTATION,
      variables: { name, url },
    });

    const created = Option.fromNullable(data.emojiCreate).pipe(
      Option.filter((payload) => payload.success),
      Option.map((payload) => payload.emoji),
    );

    return yield* Option.match(created, {
      onNone: () => Effect.fail(graphqlRejected("emojiCreate", [])),
      onSome: Effect.succeed,
    });
  },
);
