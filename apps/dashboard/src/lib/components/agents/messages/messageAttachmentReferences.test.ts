import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { describe, expect, it } from "vitest";
import { referencedAttachmentIds } from "$lib/components/agents/messages/messageAttachmentReferences";

const textPart = (text: string) => ({ type: "text", text }) as AgentUIMessage["parts"][number];

describe("referencedAttachmentIds", () => {
  it("collects every FileDownload attachment id across text parts", () => {
    const ids = referencedAttachmentIds([
      textPart('Here it is <FileDownload attachmentId="file_1" label="Report" />'),
      textPart('And <FileDownload label="Chart" attachmentId="file_2" />'),
    ]);

    expect([...ids]).toEqual(["file_1", "file_2"]);
  });

  it("collects Video asset ids alongside FileDownload attachment ids", () => {
    const ids = referencedAttachmentIds([
      textPart('<Video assetId="video_1" start={83} />'),
      textPart(
        '<FileDownload attachmentId="file_1" /> and <VideoMoment assetId="video_2" time="4" />',
      ),
    ]);

    expect([...ids]).toEqual(["video_1", "file_1"]);
  });

  it("ignores non-text parts and unrelated tags", () => {
    const ids = referencedAttachmentIds([
      textPart('<Image attachmentId="file_3" />'),
      { type: "tool-ReportProgress" } as AgentUIMessage["parts"][number],
    ]);

    expect(ids.size).toBe(0);
  });

  it("does not carry a match index between calls", () => {
    const parts = [textPart('<FileDownload attachmentId="file_1" />')];

    expect([...referencedAttachmentIds(parts)]).toEqual(["file_1"]);
    expect([...referencedAttachmentIds(parts)]).toEqual(["file_1"]);
  });
});
