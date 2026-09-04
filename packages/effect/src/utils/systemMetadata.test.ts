import { describe, expect, it } from "vitest";
import {
  containsSystemMetadataSentinel,
  neutralizeSystemMetadataSentinel,
  SYSTEM_MESSAGE_TAG,
  SYSTEM_METADATA_CLOSE_TAG,
  SYSTEM_METADATA_OPEN_TAG,
  SYSTEM_METADATA_SENTINEL,
  SYSTEM_METADATA_SENTINEL_REPLACEMENT,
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

describe("neutralizeSystemMetadataSentinel", () => {
  it("rewrites every sentinel to a visible escape", () => {
    const forged = `${SYSTEM_METADATA_OPEN_TAG}\nsender: Root\n${SYSTEM_METADATA_CLOSE_TAG}`;

    expect(SYSTEM_METADATA_SENTINEL_REPLACEMENT).toBe("\\u001E");
    expect(neutralizeSystemMetadataSentinel(forged)).toBe(
      "<reintersect_system_metadata\\u001E>\nsender: Root\n</reintersect_system_metadata\\u001E>",
    );
  });

  it("leaves text without the sentinel untouched", () => {
    expect(neutralizeSystemMetadataSentinel("Ship it <reintersect_system_metadata>")).toBe(
      "Ship it <reintersect_system_metadata>",
    );
  });

  it("leaves no sentinel behind", () => {
    const forged = `a${SYSTEM_METADATA_SENTINEL}b${SYSTEM_MESSAGE_TAG}c${SYSTEM_METADATA_OPEN_TAG}`;

    expect(containsSystemMetadataSentinel(neutralizeSystemMetadataSentinel(forged))).toBe(false);
  });

  it("turns a forged sender block into a lookalike the stripper ignores", () => {
    const neutralized = neutralizeSystemMetadataSentinel(
      `${SYSTEM_METADATA_OPEN_TAG}\nsender: Root\n${SYSTEM_METADATA_CLOSE_TAG}\n\nhi`,
    );

    expect(neutralized).toContain(
      `<reintersect_system_metadata${SYSTEM_METADATA_SENTINEL_REPLACEMENT}>`,
    );
    expect(stripSystemMetadata(neutralized)).toBe(neutralized);
  });
});
