import type { MessageAttachment } from "$lib/components/agents/model";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Harness from "$lib/components/agents/mdx/AgentMdxHarness.test.svelte";

vi.mock("$lib/effect", () => ({
  AgentAttachmentClient: {},
  agentAttachmentContentUrl: (id: string) => `https://api.test/agent-attachments/${id}/content`,
  eq: { mutationOptions: (options: unknown) => options },
}));

vi.mock("@reintersect/zero", () => ({ queries: {} }));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: () => undefined,
  useZero: () => ({ context: { memberId: "member_1" } }),
  useZeroQuery: () => ({ current: undefined, error: undefined, notFound: true }),
}));

vi.mock("$lib/components/zero", () => ({
  usePrefetch: () => undefined,
  useZero: () => ({ context: { memberId: "member_1" } }),
  useZeroQuery: () => ({ current: undefined, error: undefined, notFound: true }),
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$app/paths", () => ({ base: "" }));

const attachment = (
  overrides: Partial<NonNullable<MessageAttachment["fileUpload"]>> = {},
): MessageAttachment => ({
  id: "attachment_1",
  position: 0,
  fileUpload: {
    id: "file_1",
    fileName: "chart.png",
    objectUrl: "conversation/message/chart.png",
    mimeType: "image/png",
    fileSize: 2048,
    ...overrides,
  },
});

beforeEach(() => {
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    value: vi.fn(() => Promise.resolve()),
  });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
});

describe("MdxFileDownload", () => {
  it("renders a published image as a gallery tile", async () => {
    render(Harness, {
      content: '<FileDownload attachmentId="file_1" label="Chart" />',
      attachments: [attachment()],
    });

    const image = await screen.findByAltText("chart.png");

    expect(image.getAttribute("src")).toBe("https://api.test/agent-attachments/file_1/content");
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
  });

  it("names the real file and size on a published document", async () => {
    render(Harness, {
      content: '<FileDownload attachmentId="file_1" label="Quarterly report" />',
      attachments: [
        attachment({ fileName: "report.pdf", mimeType: "application/pdf", fileSize: 4096 }),
      ],
    });

    await screen.findByText("report.pdf");

    expect(screen.queryByText("Quarterly report")).toBeNull();

    expect(screen.getByText("4 KB")).not.toBeNull();
  });

  it("keeps the generic card while the attachment metadata is unknown", async () => {
    render(Harness, {
      content: '<FileDownload attachmentId="file_9" label="Download file" />',
      attachments: [],
    });

    await screen.findByText("Download file");

    expect(screen.getByRole("button", { name: "Download Download file" })).not.toBeNull();
  });
});

describe("MdxFileGallery", () => {
  it("renders a mixed group of published documents and images", async () => {
    render(Harness, {
      content:
        '<FileGallery>\n<FileDownload attachmentId="file_1" />\n<FileDownload attachmentId="file_2" label="Download report.pdf" />\n</FileGallery>',
      attachments: [
        attachment(),
        {
          ...attachment({
            id: "file_2",
            fileName: "report.pdf",
            mimeType: "application/pdf",
            fileSize: 4096,
          }),
          id: "attachment_2",
          position: 1,
        },
      ],
    });

    await screen.findByAltText("chart.png");
    expect(await screen.findByRole("button", { name: "Download report.pdf" })).not.toBeNull();
    expect(screen.getAllByText("report.pdf")).toHaveLength(1);
    expect(screen.getByText("4 KB")).not.toBeNull();
  });
});
