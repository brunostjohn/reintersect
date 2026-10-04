// @vitest-environment jsdom

import type { MediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import FileNodeChooserHarness from "./FileNodeChooserHarness.test.svelte";

interface PreviewProps {
  urls: { inline: string; thumbnail?: string; content?: "api" | "direct" };
  available: boolean;
  live: boolean;
  actions?: (anchor: Node) => void;
}

interface ActionButtonProps {
  "aria-label": string;
  run: () => Promise<void>;
}

const { preview } = vi.hoisted(() => ({
  preview: { props: undefined as PreviewProps | undefined },
}));

vi.mock("@reintersect/ui/file-preview", async () => ({
  filePreviewKind: (await import("@reintersect/effect/types")).filePreviewKind,
  storedTextPreview: () => undefined,
  FilePreview: (anchor: Node, props: PreviewProps) => {
    preview.props = props;
    props.actions?.(anchor);
  },
}));

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    cn: (...classes: ReadonlyArray<unknown>) => classes.filter(Boolean).join(" "),
    useActionFeedback: () => ({ running: false, run: (action: () => Promise<void>) => action() }),
    AsyncActionButton: (anchor: ChildNode, props: ActionButtonProps) => {
      const button = document.createElement("button");
      button.setAttribute("aria-label", props["aria-label"]);
      button.onclick = () => void props.run();
      anchor.before(button);
    },
    Button: (anchor: ChildNode) => {
      const button = document.createElement("button");
      button.dataset.inert = "true";
      anchor.before(button);
    },
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/useActionFeedback", async (importOriginal) => {
  const { useActionFeedback } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useActionFeedback };
});
vi.mock("@reintersect/ui/components/AsyncActionButton", async () => ({
  default: (await uiStubs()).AsyncActionButton,
}));
vi.mock("@reintersect/ui/components/Button", async () => ({ default: (await uiStubs()).Button }));

vi.mock("#svelte/nodes/codeBlock/InteractiveCodeBlock.svelte", () => ({ default: vi.fn() }));

const ASSETS = "https://assets.example.test";

const createMedia = () => {
  const download = vi.fn(async (fileId: string) => ({
    url: `${ASSETS}/${fileId}?download=1`,
    fileName: "report.pdf",
    mimeType: "application/pdf",
  }));
  const media: MediaAdapter = {
    variantUrl: ({ fileUploadId, width, format }) =>
      `${ASSETS}/${fileUploadId}?w=${width}&f=${format}`,
    imageUrl: ({ fileUploadId }) => `${ASSETS}/${fileUploadId}`,
    fileUrl: ({ fileUploadId }) => `${ASSETS}/${fileUploadId}`,
    fileContent: "direct",
    downloads: {
      file: { mutationFn: download },
      image: { mutationFn: download },
    },
  };

  return { media, download };
};

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (props: {
  media?: MediaAdapter;
  interactive: boolean;
  id?: string;
  file?: string;
}) => {
  mounted.push(mount(FileNodeChooserHarness, { target: document.body, props }));
  flushSync();
};

const buttonLabels = () =>
  Array.from(document.querySelectorAll("button[aria-label]")).map((button) =>
    button.getAttribute("aria-label"),
  );

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  preview.props = undefined;
  vi.restoreAllMocks();
});

describe("FileNodeChooser with a static media adapter", () => {
  it("previews an upload from the adapter's URLs without Zero or an upload provider", () => {
    const { media } = createMedia();

    render({ media, interactive: true, id: "uploadreport" });

    expect(preview.props?.urls.inline).toBe(`${ASSETS}/uploadreport`);
    expect(preview.props?.urls.thumbnail).toBe(`${ASSETS}/uploadreport?w=320&f=webp`);
    expect(preview.props?.urls.content).toBe("direct");
    expect(preview.props?.available).toBe(true);
    expect(document.querySelector("file")?.getAttribute("data-id")).toBe("uploadreport");
  });

  it("downloads through the adapter's download capability", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { media, download } = createMedia();

    render({ media, interactive: true, id: "uploadreport" });

    expect(buttonLabels()).toStrictEqual(["Download file"]);

    document.querySelector<HTMLButtonElement>("[aria-label='Download file']")?.click();

    await vi.waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(download).toHaveBeenCalledWith("uploadreport", expect.anything());
    expect(click.mock.contexts[0]).toMatchObject({ href: `${ASSETS}/uploadreport?download=1` });
  });

  it("renders the static variant from the same adapter", () => {
    const { media } = createMedia();

    render({ media, interactive: false, id: "uploadreport" });

    expect(preview.props?.live).toBe(false);
    expect(preview.props?.urls.inline).toBe(`${ASSETS}/uploadreport`);
    expect(document.querySelectorAll("button[data-inert]")).toHaveLength(1);
  });
});

describe("FileNodeChooser without a media adapter", () => {
  it("renders an upload read-only and unavailable instead of throwing", () => {
    render({ interactive: true, id: "uploadreport" });

    expect(preview.props?.available).toBe(false);
    expect(buttonLabels()).toStrictEqual([]);
  });

  it("still offers a pending data URL for download", () => {
    render({ interactive: true, file: "data:application/pdf;base64,JVBERi0=" });

    expect(preview.props?.available).toBe(true);
    expect(buttonLabels()).toStrictEqual(["Download file"]);
  });
});
