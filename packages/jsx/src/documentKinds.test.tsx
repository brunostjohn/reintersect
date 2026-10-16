/** @jsxImportSource @reintersect/jsx */

import { describe, expect, it } from "@effect/vitest";
import {
  CustomEmoji,
  Document,
  Image,
  Paragraph,
  Quote,
  Reference,
  type ReintersectElement,
  type ReintersectQuoteAnchor,
  Video,
  VideoMoment,
} from "@reintersect/jsx";
import { inspectReintersectDocumentInput, renderReintersect } from "@reintersect/jsx/internal";
import { Effect } from "effect";

const ANCHOR: ReintersectQuoteAnchor = { exact: "Ship it", prefix: "", start: 0, suffix: "" };
const TICKET_URL = "https://tickets.example.com/42";

const renderContent = (element: ReintersectElement) =>
  renderReintersect(element).pipe(
    Effect.map((input) => inspectReintersectDocumentInput(input).content),
  );

describe("video, custom emoji, and reference kinds", () => {
  it.effect("renders an existing video with asset fields left for the server", () =>
    Effect.gen(function* () {
      const content = yield* renderContent(
        <Document>
          <Video assetId="video-1" />
        </Document>,
      );

      expect(content).toEqual([
        {
          attrs: {
            aspectRatio: null,
            durationMs: null,
            id: "video-1",
            size: 0,
            title: "",
            type: null,
          },
          type: "video",
        },
      ]);
    }),
  );

  it.effect("renders inline video moments and custom emoji", () =>
    Effect.gen(function* () {
      const content = yield* renderContent(
        <Document>
          See <VideoMoment assetId="video-1" timeMs={42_000} label="Demo" />{" "}
          <CustomEmoji id="emoji-1" name="ship_it" />
        </Document>,
      );

      expect(content).toEqual([
        {
          content: [
            { text: "See ", type: "text" },
            {
              attrs: { assetId: "video-1", label: "Demo", timeMs: 42_000 },
              type: "videoMoment",
            },
            { text: " ", type: "text" },
            { attrs: { id: "emoji-1", name: "ship_it" }, type: "customEmoji" },
          ],
          type: "paragraph",
        },
      ]);
    }),
  );

  it.effect("rejects invalid video, moment, and custom emoji attributes", () =>
    Effect.gen(function* () {
      const blankVideo = yield* renderReintersect(<Video assetId=" " />).pipe(Effect.flip);
      const lateMoment = yield* renderReintersect(
        <VideoMoment assetId="video-1" timeMs={86_400_001} label="Late" />,
      ).pipe(Effect.flip);
      const missingLabel = yield* renderReintersect(
        VideoMoment({ assetId: "video-1", timeMs: 0 } as never),
      ).pipe(Effect.flip);
      const loudEmoji = yield* renderReintersect(<CustomEmoji id="emoji-1" name="ShipIt" />).pipe(
        Effect.flip,
      );

      expect(blankVideo).toMatchObject({
        _tag: "ReintersectDocumentInvalidAttributesError",
        attribute: "assetId",
        element: "video",
        path: ["children", 0, "properties", "assetId"],
        reason: "blank",
      });
      expect(lateMoment).toMatchObject({ attribute: "timeMs", reason: "out-of-range" });
      expect(missingLabel).toMatchObject({ attribute: "label", reason: "missing" });
      expect(loudEmoji).toMatchObject({ attribute: "name", reason: "invalid-format" });
    }),
  );

  it.effect("renders references as chips, blocks, or links", () =>
    Effect.gen(function* () {
      const content = yield* renderContent(
        <Document>
          <Paragraph>
            <Reference provider="integration" identifier="app-1:ticket:42" url={TICKET_URL} />{" "}
            <Reference
              display="link"
              provider="web"
              identifier={TICKET_URL}
              title="Ticket 42"
              url={TICKET_URL}
            />
          </Paragraph>
          <Reference display="block" provider="web" identifier={TICKET_URL} url={TICKET_URL} />
        </Document>,
      );
      const attrs = { identifier: TICKET_URL, provider: "web", title: null, url: TICKET_URL };

      expect(content).toEqual([
        {
          content: [
            {
              attrs: { ...attrs, identifier: "app-1:ticket:42", provider: "integration" },
              type: "externalReference",
            },
            { text: " ", type: "text" },
            {
              marks: [
                {
                  attrs: {
                    class: null,
                    href: TICKET_URL,
                    rel: "noopener noreferrer nofollow",
                    target: "_blank",
                    title: null,
                  },
                  type: "link",
                },
              ],
              text: "Ticket 42",
              type: "text",
            },
          ],
          type: "paragraph",
        },
        { attrs, type: "referenceBlock" },
      ]);
    }),
  );

  it.effect("checks reference URLs and integration identifiers structurally", () =>
    Effect.gen(function* () {
      const insecure = yield* renderReintersect(
        <Reference provider="web" identifier="page" url="http://example.com" />,
      ).pipe(Effect.flip);
      const malformed = yield* renderReintersect(
        <Reference provider="integration" identifier="Ticket 42" url={TICKET_URL} />,
      ).pipe(Effect.flip);

      expect(insecure).toMatchObject({ attribute: "url", reason: "invalid-format" });
      expect(malformed).toMatchObject({ attribute: "identifier", reason: "invalid-format" });
    }),
  );
});

describe("quotes", () => {
  it.effect("renders a sourced quote with inferred paragraphs", () =>
    Effect.gen(function* () {
      const content = yield* renderContent(
        <Document>
          <Quote source={{ id: "post-1", kind: "post" }} anchor={ANCHOR}>
            Ship it
          </Quote>
        </Document>,
      );

      expect(content).toEqual([
        {
          attrs: { anchor: ANCHOR, source: { id: "post-1", kind: "post" } },
          content: [{ content: [{ text: "Ship it", type: "text" }], type: "paragraph" }],
          type: "quote",
        },
      ]);
    }),
  );

  it.effect("accepts call summary sources", () =>
    Effect.gen(function* () {
      const source = {
        id: "call-1",
        kind: "callSummary",
        postId: "post-1",
        target: { _tag: "item", item: 1, topic: 0 },
        teamSlug: "platform",
      } as const;
      const content = yield* renderContent(
        <Quote source={source} anchor={ANCHOR}>
          Ship it
        </Quote>,
      );

      expect(content?.[0]?.attrs).toEqual({ anchor: ANCHOR, source });
    }),
  );

  it.effect("rejects invalid quote sources", () =>
    Effect.gen(function* () {
      const wideCall = yield* renderReintersect(
        <Quote
          source={{
            fromSeq: 0,
            id: "call-1",
            kind: "call",
            postId: "post-1",
            spokenAt: null,
            startMs: 0,
            toSeq: 61,
          }}
          anchor={ANCHOR}
        >
          Ship it
        </Quote>,
      ).pipe(Effect.flip);
      const extraKey = yield* renderReintersect(
        <Quote source={{ id: "post-1", kind: "post", url: "x" } as never} anchor={ANCHOR}>
          Ship it
        </Quote>,
      ).pipe(Effect.flip);

      expect(wideCall).toMatchObject({
        _tag: "ReintersectDocumentInvalidAttributesError",
        attribute: "source",
        element: "quote",
        reason: "out-of-range",
      });
      const unknownKind = yield* renderReintersect(
        <Quote source={{ id: "post-1", kind: "thread" } as never} anchor={ANCHOR}>
          Ship it
        </Quote>,
      ).pipe(Effect.flip);

      expect(extraKey).toMatchObject({
        attribute: "source",
        path: ["children", 0, "properties", "source", "url"],
        reason: "unknown",
      });
      expect(unknownKind).toMatchObject({
        path: ["children", 0, "properties", "source", "kind"],
        reason: "wrong-type",
      });
    }),
  );

  it.effect("rejects quotes containing excluded content", () =>
    Effect.gen(function* () {
      const nested = yield* renderReintersect(
        <Quote source={{ id: "post-1", kind: "post" }} anchor={ANCHOR}>
          <Quote source={{ id: "post-2", kind: "post" }} anchor={ANCHOR}>
            Inner
          </Quote>
        </Quote>,
      ).pipe(Effect.flip);
      const image = yield* renderReintersect(
        <Quote source={{ id: "post-1", kind: "post" }} anchor={ANCHOR}>
          <Image assetId="image-1" />
        </Quote>,
      ).pipe(Effect.flip);

      expect(nested).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        child: "quote",
        constraint: "excluded-child",
        parent: "quote",
      });
      expect(image).toMatchObject({ child: "image", constraint: "excluded-child" });
    }),
  );
});
