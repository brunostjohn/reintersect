import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  reducedDetailPart,
  STORED_CONNECTOR_OUTPUT,
  STORED_OUTPUT_PARTS,
} from "./storedOutputFixtures";
import { storedToolOutputOf } from "./storedToolOutput";

const outputOf = (part: unknown) => (part as { readonly output: unknown }).output;

describe("storedToolOutputOf", () => {
  it("reads a connector summary call by call", () => {
    const view = storedToolOutputOf(
      outputOf(reducedDetailPart(STORED_OUTPUT_PARTS.nativeConnector)),
    );

    expect(view).toEqual(
      Option.some({
        kind: "connector",
        error: undefined,
        calls: [
          {
            index: 0,
            toolSlug: "COMPOSIO_SEARCH_WEB",
            successful: true,
            error: undefined,
            itemCount: 2,
            preview: expect.stringContaining("effect.website"),
            sources: [
              {
                hostname: "effect.website",
                url: "https://effect.website/docs/schema/getting-started/",
                title: "Getting started with Effect Schema",
                publishedDate: "2026-08-14",
              },
              {
                hostname: "github.com",
                url: "https://github.com/Effect-TS/effect/discussions/4120",
                title: "decodeUnknown versus decode",
              },
            ],
          },
          {
            index: 1,
            toolSlug: "LINEAR_LIST_ISSUES",
            successful: true,
            error: undefined,
            itemCount: 3,
            preview: expect.stringContaining("REI-412"),
            sources: [],
          },
          {
            index: 2,
            toolSlug: "GMAIL_SEND_EMAIL",
            successful: false,
            error: "401 Unauthorized: reconnect Gmail to send email.",
            itemCount: undefined,
            preview: undefined,
            sources: [],
          },
        ],
      }),
    );
  });

  it("reads a connector output that was not connector-shaped as its preview", () => {
    expect(
      storedToolOutputOf(outputOf(reducedDetailPart(STORED_OUTPUT_PARTS.failedConnector))),
    ).toEqual(Option.some({ kind: "preview", preview: "Request timed out." }));
  });

  it("reads any other oversized output as its truncated preview", () => {
    const view = Option.getOrThrow(
      storedToolOutputOf(outputOf(reducedDetailPart(STORED_OUTPUT_PARTS.harnessMcp))),
    );

    expect(view.kind).toBe("preview");
    expect(view.kind === "preview" && view.preview.startsWith('{"issues":[{"id":"REI-1"')).toBe(
      true,
    );
    expect(view.kind === "preview" && view.preview.endsWith("…")).toBe(true);
  });

  it("leaves a full output alone", () => {
    expect(storedToolOutputOf(STORED_CONNECTOR_OUTPUT)).toEqual(Option.none());
    expect(storedToolOutputOf("Request timed out.")).toEqual(Option.none());
    expect(storedToolOutputOf(undefined)).toEqual(Option.none());
  });
});
