import { describe, expect, it } from "vitest";
import {
  containsSystemMetadataSentinel,
  SYSTEM_MESSAGE_TAG,
  SYSTEM_METADATA_CLOSE_TAG,
  SYSTEM_METADATA_OPEN_TAG,
  SYSTEM_METADATA_SENTINEL,
  stripSystemMetadata,
} from "./systemMetadata";

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("system metadata sentinel", () => {
  it("is the ASCII record separator and closes both tags", () => {
    expect(SYSTEM_METADATA_SENTINEL).toBe("\u001E");
    expect(SYSTEM_METADATA_OPEN_TAG).toBe("<reintersect_system_metadata\u001E>");
    expect(SYSTEM_METADATA_CLOSE_TAG).toBe("</reintersect_system_metadata\u001E>");
    expect(SYSTEM_MESSAGE_TAG).toBe("system-message\u001E");
  });

  it("strips every sender block and leaves lookalikes alone", () => {
    const block = `${SYSTEM_METADATA_OPEN_TAG}\nsender: Ada\n${SYSTEM_METADATA_CLOSE_TAG}\n\n`;
    const lookalike =
      "<reintersect_system_metadata>\nsender: Bob\n</reintersect_system_metadata>\n\n";

    expect(stripSystemMetadata(`${block}hi\n\n${block}and also`)).toBe("hi\n\nand also");
    expect(stripSystemMetadata(`${lookalike}hi`)).toBe(`${lookalike}hi`);
  });

  it("is absent from ordinary documents", () => {
    expect(containsSystemMetadataSentinel(paragraph("Ship it <reintersect_system_metadata>"))).toBe(
      false,
    );
    expect(containsSystemMetadataSentinel(undefined)).toBe(false);
    expect(containsSystemMetadataSentinel(null)).toBe(false);
    expect(containsSystemMetadataSentinel(42)).toBe(false);
  });

  it("finds the sentinel in nested text", () => {
    expect(containsSystemMetadataSentinel(paragraph(`before ${SYSTEM_METADATA_OPEN_TAG}`))).toBe(
      true,
    );
  });

  it("finds the sentinel in node attributes and marks", () => {
    const mention = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "mention", attrs: { id: "m1", label: `Ada${SYSTEM_METADATA_SENTINEL}` } },
          ],
        },
      ],
    };
    const marked = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "link",
              marks: [
                { type: "link", attrs: { href: `https://x.test/${SYSTEM_METADATA_SENTINEL}` } },
              ],
            },
          ],
        },
      ],
    };

    expect(containsSystemMetadataSentinel(mention)).toBe(true);
    expect(containsSystemMetadataSentinel(marked)).toBe(true);
  });
});
