import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  archiveMediaPartPrefix,
  archiveMediaRef,
  parseArchiveMediaRef,
} from "#chatImport/discord/files/archiveMedia";
import { refreshChannelId } from "#chatImport/discord/files/download";

describe("archive media references", () => {
  it("round-trips a part id and an entry path", () => {
    const ref = archiveMediaRef({ partId: "part_1", entryPath: "export/general_Files/a b.png" });

    expect(ref).toBe("archive:part_1/export/general_Files/a b.png");
    expect(ref.startsWith(archiveMediaPartPrefix("part_1"))).toBe(true);
    expect(parseArchiveMediaRef(ref)).toEqual(
      Option.some({ partId: "part_1", entryPath: "export/general_Files/a b.png" }),
    );
  });

  it("ignores CDN URLs and malformed references", () => {
    expect(parseArchiveMediaRef("https://cdn.discordapp.com/attachments/1/2/a.png")).toEqual(
      Option.none(),
    );
    expect(parseArchiveMediaRef("archive:part_1")).toEqual(Option.none());
    expect(parseArchiveMediaRef("archive:/entry.png")).toEqual(Option.none());
    expect(parseArchiveMediaRef("archive:part_1/")).toEqual(Option.none());
    expect(parseArchiveMediaRef(null)).toEqual(Option.none());
  });
});

describe("refreshChannelId", () => {
  const base = { sourceChannelId: "C", sourceMessageId: "M" };

  it("reads channel messages from the channel", () => {
    expect(refreshChannelId({ ...base, sourceThreadId: null, kind: Option.some("text") })).toBe(
      "C",
    );
  });

  it("reads thread replies from the thread", () => {
    expect(refreshChannelId({ ...base, sourceThreadId: "T", kind: Option.some("text") })).toBe("T");
  });

  it("reads a message-started thread starter from the parent channel", () => {
    expect(
      refreshChannelId({
        sourceChannelId: "C",
        sourceMessageId: "T",
        sourceThreadId: "T",
        kind: Option.some("announcement"),
      }),
    ).toBe("C");
  });

  it("reads a forum post starter from the post", () => {
    expect(
      refreshChannelId({
        sourceChannelId: "F",
        sourceMessageId: "P",
        sourceThreadId: "P",
        kind: Option.some("forum"),
      }),
    ).toBe("P");
  });
});
