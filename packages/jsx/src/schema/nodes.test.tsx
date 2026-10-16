/** @jsxImportSource @reintersect/jsx */

import { describe, expect, it } from "@effect/vitest";
import {
  Bold,
  CustomEmoji,
  Document,
  Heading,
  Link,
  ListItem,
  Mention,
  OrderedList,
  Quote,
  Reference,
  Table,
  TableCell,
  TableRow,
  Video,
  VideoMoment,
} from "@reintersect/jsx";
import { inspectReintersectDocumentInput, renderReintersect } from "@reintersect/jsx/internal";
import { Effect, Schema } from "effect";
import { decodeReintersectDocumentNode, ReintersectDocumentNodeSchema } from "#schema/index";

describe("ReintersectDocumentNodeSchema", () => {
  it.effect("decodes every node kind the JSX runtime renders", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(
        <Document>
          <Heading level={2}>
            <Bold>Release</Bold> <Link href="https://reintersect.com">notes</Link>
          </Heading>
          <OrderedList>
            <ListItem>
              <Mention id="person-1" type="person" /> <CustomEmoji id="emoji-1" name="shipit" />
            </ListItem>
          </OrderedList>
          <Video assetId="video-1" />
          <Quote
            source={{ id: "post-1", kind: "post" }}
            anchor={{ exact: "Ship it", prefix: "", start: 0, suffix: "" }}
          >
            Ship it at <VideoMoment assetId="video-1" timeMs={1000} label="Demo" />
          </Quote>
          <Table>
            <TableRow>
              <TableCell>
                <Reference provider="web" identifier="https://a.example" url="https://a.example" />
              </TableCell>
            </TableRow>
          </Table>
        </Document>,
      );
      const document = inspectReintersectDocumentInput(input);
      const decoded = yield* decodeReintersectDocumentNode(document);

      expect(decoded).toEqual(document);
    }),
  );

  it.effect("keeps node and mark types added later as untyped fallbacks", () =>
    Effect.gen(function* () {
      const poll = {
        attrs: { id: "poll-1", options: [] },
        content: [{ marks: [{ type: "highlight" }], text: "Vote", type: "text" }],
        type: "poll",
      };

      expect(yield* decodeReintersectDocumentNode(poll)).toEqual(poll);
    }),
  );

  it.effect("rejects known nodes and marks whose attributes are malformed", () =>
    Effect.gen(function* () {
      const heading = yield* decodeReintersectDocumentNode({
        attrs: { level: "one" },
        type: "heading",
      }).pipe(Effect.flip);
      const link = yield* decodeReintersectDocumentNode({
        marks: [{ type: "link" }],
        text: "x",
        type: "text",
      }).pipe(Effect.flip);

      expect(heading._tag).toBe("ParseError");
      expect(link._tag).toBe("ParseError");
      expect(Schema.is(ReintersectDocumentNodeSchema)({ type: "video" })).toBe(false);
    }),
  );
});
