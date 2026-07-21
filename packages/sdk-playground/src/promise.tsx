import {
  Bold,
  CodeBlock,
  createReintersectClient,
  Document,
  Emoji,
  Heading,
  Image,
  Italic,
  ListItem,
  Mention,
  Paragraph,
  UnorderedList,
} from "@reintersect/sdk";
import { DEFAULT_PLAYGROUND_BASE_URL } from "./config";

await using reintersect = createReintersectClient({
  baseUrl: process.env.REINTERSECT_BASE_URL ?? DEFAULT_PLAYGROUND_BASE_URL,
});

const image = await Bun.file("/Users/brunostjohn/Downloads/image.png").arrayBuffer();

const { data: createdReply, error } = await reintersect.replies.create(
  {
    conversationId: "testing-123-az28gyc1",
    content: (
      <Document>
        <Paragraph>
          This circle is <Bold>fun!</Bold> I will use an image to show you my{" "}
          <Italic>enjoyment!</Italic>
        </Paragraph>
        <Image source={image} name={"joy.png"} type={"image/png"} />
        <Paragraph>Circles that I love:</Paragraph>
        <UnorderedList>
          <ListItem>
            <Paragraph>
              <Mention type={"circle"} slug={"all-hands"} /> for always having{" "}
              <Bold>delightful meetings!</Bold>
            </Paragraph>
          </ListItem>
          <ListItem>
            <Paragraph>
              <Mention type={"circle"} slug={"bruno-only"} /> for always being{" "}
              <Italic>friendly!</Italic> <Emoji name={"rainbow"} />
            </Paragraph>
          </ListItem>
        </UnorderedList>
        <Heading level={1}>Conclusion:</Heading>
        <CodeBlock language="typescript">
          {`import assert from "node:assert";\n\n`}
          {"assert(areYouAllAwesome) // returns true!"}
        </CodeBlock>
      </Document>
    ),
  },
  { strict: true },
);

if (error) {
  console.error(error);
} else {
  console.dir(createdReply);
}
