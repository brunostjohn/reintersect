import type { MessageAttachment } from "$lib/components/agents/model";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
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

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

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
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );

  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    value: vi.fn(() => Promise.resolve()),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
  const images = ["title.png", "gameplay.png", "paused.png"].map((fileName, position) => ({
    ...attachment({ id: `image_${position}`, fileName }),
    id: `attachment_${position}`,
    position,
  }));
  const imageTags = images.map((_, index) => `<FileDownload attachmentId="image_${index}" />`);

  it("opens the selected screenshot in a shared gallery that excludes the HTML download", async () => {
    render(Harness, {
      content: `<FileGallery>\n<FileDownload attachmentId="game" />\n${imageTags.join("\n")}\n</FileGallery>`,
      attachments: [
        attachment({ id: "game", fileName: "game.html", mimeType: "text/html" }),
        ...images,
      ],
    });

    await fireEvent.click(await screen.findByRole("button", { name: "View gameplay.png" }));

    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });

    await waitFor(() => expect(viewer.textContent).toContain("2 / 3"));
    expect(
      await within(viewer).findByRole("button", { name: "View image 1: title.png" }),
    ).not.toBeNull();
    expect(within(viewer).queryByText("game.html")).toBeNull();

    await fireEvent.click(within(viewer).getByRole("button", { name: "View image 3: paused.png" }));
    await waitFor(() => expect(viewer.textContent).toContain("3 / 3"));
  });

  it("keeps other file galleries, photo galleries, and standalone images separate", async () => {
    render(Harness, {
      content: [
        `<FileGallery>\n${imageTags.slice(0, 2).join("\n")}\n</FileGallery>`,
        `<FileGallery>\n${imageTags[2]}\n</FileGallery>`,
        '<Gallery>\n<Image src="https://images.example/photo.png" alt="Photo" />\n</Gallery>',
        imageTags[2],
      ].join("\n\n"),
      attachments: images,
    });

    await fireEvent.click(await screen.findByRole("button", { name: "View title.png" }));

    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });

    await waitFor(() => expect(viewer.textContent).toContain("1 / 2"));
    expect(within(viewer).queryByRole("button", { name: /paused|Photo/ })).toBeNull();

    await fireEvent.click(within(viewer).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await fireEvent.click(screen.getAllByRole("button", { name: "View paused.png" })[0]);

    const secondViewer = await screen.findByRole("dialog", { name: "Image viewer" });

    await waitFor(() => expect(secondViewer.textContent).toContain("1 / 1"));
    expect(within(secondViewer).queryByRole("navigation", { name: "Image thumbnails" })).toBeNull();
  });

  it("joins nested images and photo galleries to the enclosing file gallery", async () => {
    render(Harness, {
      content: `<FileGallery>
${imageTags[0]}
<Image src="https://images.example/inline.png" alt="Inline" />
<Gallery>
<Image src="https://images.example/photo.png" alt="Photo" />
</Gallery>
</FileGallery>`,
      attachments: images,
    });

    await fireEvent.click(await screen.findByRole("button", { name: "View image: Inline" }));

    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });

    await waitFor(() => expect(viewer.textContent).toContain("2 / 3"));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    await fireEvent.click(
      await within(viewer).findByRole("button", { name: "View image 3: Photo" }),
    );
    await waitFor(() => expect(viewer.textContent).toContain("3 / 3"));
  });

  it("preserves repeated attachment occurrences as separate slides", async () => {
    render(Harness, {
      content: `<FileGallery>\n${imageTags[0]}\n${imageTags[0]}\n</FileGallery>`,
      attachments: images,
    });

    await screen.findAllByRole("button", { name: "View title.png" });
    await fireEvent.click(screen.getAllByRole("button", { name: "View title.png" })[1]);

    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });

    await waitFor(() => expect(viewer.textContent).toContain("2 / 2"));
  });

  it("registers metadata arriving later in visual order and removes unavailable images", async () => {
    const { rerender } = render(Harness, {
      content: `<FileGallery>\n${imageTags.join("\n")}\n</FileGallery>`,
      attachments: images.slice(1),
    });

    await screen.findByRole("button", { name: "View gameplay.png" });
    await rerender({ attachments: images });
    await fireEvent.click(await screen.findByRole("button", { name: "View title.png" }));

    const viewer = await screen.findByRole("dialog", { name: "Image viewer" });

    await waitFor(() => expect(viewer.textContent).toContain("1 / 3"));
    await rerender({ attachments: images.slice(0, 1) });
    await waitFor(() => expect(viewer.textContent).toContain("1 / 1"));
    await rerender({ attachments: [] });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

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
