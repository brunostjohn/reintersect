/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { fireEvent, render } from "@testing-library/react-native";
import { Dimensions, Image, PixelRatio } from "react-native";
import { TiptapContentProvider } from "./context";
import { ReferenceCard } from "./referenceNodes";
import { TiptapContent } from "./TiptapContent";

jest.mock("@reintersect/ui-react-native", () => {
  const { createContext } = require("react");
  const { Image: NativeImage, Text } = require("react-native");

  return {
    cn: (...values: string[]) => values.filter(Boolean).join(" "),
    Icon: () => null,
    RemoteImage: NativeImage,
    Text,
    TextClassContext: createContext(undefined),
  };
});

jest.mock("@reintersect/copy/messages", () => ({
  m: new Proxy({}, { get: (_target, key) => () => String(key) }),
}));
jest.mock("./symbol", () => ({ ContentIcon: () => null }));
jest.mock("./codeHighlight", () => ({ highlightCode: () => undefined }));

const assetBaseUrl = "https://api.example.com";
const assetHeaders = { Cookie: "session" };
const referenceAttrs = {
  provider: "web" as const,
  identifier: "https://example.com/guide",
  url: "https://example.com/guide",
  title: "Guide",
};
const referenceImage = { webPageId: "page-1", key: "cover-1", width: 2000, height: 1000 };

const imageDocument = (attrs: Record<string, unknown>) => ({
  type: "doc",
  content: [{ type: "image", attrs: { src: "upload-1", title: "Photo", ...attrs } }],
});

const mockViewport = (width: number, density: number) => {
  jest.spyOn(PixelRatio, "get").mockReturnValue(density);
  jest
    .spyOn(Dimensions, "get")
    .mockReturnValue({ width, height: 844, scale: density, fontScale: 1 });
};

afterEach(() => jest.restoreAllMocks());

describe("inline image variants", () => {
  it.each([
    [1, 240, 320],
    [1, 390, 768],
    [2, 390, 1536],
    [3, 390, 1536],
    [3, 1024, 2560],
    [4, 1024, 2560],
  ])("uses a generated rung for %sx density at %s points", (density, width, expected) => {
    mockViewport(width, density);

    const screen = render(
      <TiptapContentProvider assetBaseUrl={assetBaseUrl} assetHeaders={assetHeaders}>
        <TiptapContent content={imageDocument({})} />
      </TiptapContentProvider>,
    );

    expect(screen.UNSAFE_getByType(Image).props.source).toEqual({
      uri: `${assetBaseUrl}/asset/image/upload-1/Photo?w=${expected}&f=webp`,
      headers: assetHeaders,
    });
  });

  it("uses the preferred portrait width and preserves the lightbox callback", () => {
    mockViewport(1024, 3);
    const onPressImage = jest.fn();
    const attrs = { src: "upload-1", title: "Photo", width: 200, height: 1000 };
    const screen = render(
      <TiptapContentProvider
        assetBaseUrl={assetBaseUrl}
        assetHeaders={assetHeaders}
        onPressImage={onPressImage}
      >
        <TiptapContent content={imageDocument(attrs)} />
      </TiptapContentProvider>,
    );

    expect(screen.UNSAFE_getByType(Image).props.source.uri).toBe(
      `${assetBaseUrl}/asset/image/upload-1/Photo?w=320&f=webp`,
    );
    fireEvent.press(screen.getByRole("imagebutton"));
    expect(onPressImage).toHaveBeenCalledWith(attrs);
  });

  it.each([
    "https://images.example.com/photo.png",
    "https://api.example.com.evil.test/photo.png",
    "file:///photo.png",
    "blob:https://api.example.com/preview-1",
    "data:image/png;base64,preview",
  ])("preserves external and local sources without credentials: %s", (src) => {
    mockViewport(1024, 3);

    const screen = render(
      <TiptapContentProvider assetBaseUrl={assetBaseUrl} assetHeaders={assetHeaders}>
        <TiptapContent content={imageDocument({ src })} />
      </TiptapContentProvider>,
    );

    expect(screen.UNSAFE_getByType(Image).props.source).toEqual({ uri: src });
  });
});

describe("reference cover variants", () => {
  it.each([
    [1, 240, 320],
    [1, 390, 768],
    [2, 390, 1536],
    [3, 390, 1536],
    [3, 1024, 1536],
  ])("uses the link ladder for %sx density at %s points", (density, width, expected) => {
    mockViewport(width, density);

    const screen = render(
      <TiptapContentProvider assetBaseUrl={assetBaseUrl} assetHeaders={assetHeaders}>
        <ReferenceCard attrs={referenceAttrs} image={referenceImage} />
      </TiptapContentProvider>,
    );

    expect(screen.UNSAFE_getByType(Image).props.source).toEqual({
      uri: `${assetBaseUrl}/link/image/page-1/cover-1?w=${expected}&f=webp`,
      headers: assetHeaders,
    });
  });

  it("keeps the reference usable when the cover fails", () => {
    mockViewport(390, 3);
    const onOpenLink = jest.fn();
    const screen = render(
      <TiptapContentProvider
        assetBaseUrl={assetBaseUrl}
        assetHeaders={assetHeaders}
        onOpenLink={onOpenLink}
      >
        <ReferenceCard attrs={referenceAttrs} image={referenceImage} />
      </TiptapContentProvider>,
    );

    fireEvent(screen.UNSAFE_getByType(Image), "error");
    expect(screen.UNSAFE_queryByType(Image)).toBeNull();
    fireEvent.press(screen.getByRole("link"));
    expect(onOpenLink).toHaveBeenCalledWith(referenceAttrs.url);
  });
});
