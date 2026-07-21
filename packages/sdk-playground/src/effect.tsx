/** @jsxImportSource @reintersect/sdk/effect */

import { FileSystem } from "@effect/platform";
import { BunFileSystem, BunRuntime } from "@effect/platform-bun";
import {
  Bold,
  CodeBlock,
  Emoji,
  Heading,
  Image,
  Italic,
  ListItem,
  Mention,
  Reintersect,
  ReintersectClient,
  UnorderedList,
} from "@reintersect/sdk/effect";
import { Config, Console, Effect, Layer } from "effect";
import { DEFAULT_PLAYGROUND_BASE_URL } from "./config";

await Effect.gen(function* () {
  const reintersect = yield* Reintersect;
  const fs = yield* FileSystem.FileSystem;

  const image = yield* fs.readFile("/Users/brunostjohn/Downloads/image.png");

  const createdReply = yield* reintersect.replies.create({
    conversationId: "testing-123-az28gyc1",
    content: (
      <>
        This circle is <Bold>fun!</Bold> I will use an image to show you my{" "}
        <Italic>enjoyment!</Italic>
        <Image source={image} name={"joy.png"} type={"image/png"} />
        Circles that I love:
        <UnorderedList>
          <ListItem>
            <Mention type={"circle"} slug={"all-hands"} /> for always having{" "}
            <Bold>delightful meetings!</Bold>
          </ListItem>
          <ListItem>
            <Mention type={"circle"} slug={"bruno-only"} /> for always being{" "}
            <Italic>friendly!</Italic> <Emoji name={"rainbow"} />
          </ListItem>
        </UnorderedList>
        <Heading level={1}>Conclusion:</Heading>
        <CodeBlock language="typescript">
          {`import assert from "node:assert";\n\n`}
          {"assert(areYouAllAwesome) // returns true!"}
        </CodeBlock>
      </>
    ),
  });

  yield* Console.log(createdReply);
}).pipe(
  Effect.provide(
    Layer.mergeAll(
      ReintersectClient.layerConfig({
        apiKey: Config.redacted("REINTERSECT_API_KEY"),
        baseUrl: Config.string("REINTERSECT_BASE_URL").pipe(
          Config.withDefault(DEFAULT_PLAYGROUND_BASE_URL),
        ),
      }),
      BunFileSystem.layer,
    ),
  ),
  BunRuntime.runMain,
);
