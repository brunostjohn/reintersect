/// <reference types="jest" />

import { act, renderHook } from "@testing-library/react-native";
import { useImageAttachments } from "./useImageAttachments";

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@tanstack/react-query", () => ({ useMutation: () => ({ mutateAsync: jest.fn() }) }));
jest.mock("expo-image-manipulator", () => ({}));
jest.mock("expo-image-picker", () => ({}));
jest.mock("expo-sqlite/kv-store", () => ({}));
jest.mock("@/lib/effect/api", () => ({ APIClient: {} }));
jest.mock("@/lib/effect/client", () => ({
  eq: { mutationOptions: (options: unknown) => options },
}));

const gif = {
  id: 123,
  slug: "hello",
  title: "Hello",
  type: "gif" as const,
  file: {
    hd: { gif: { url: "https://static.klipy.com/hello.gif?token=keep", width: 400, height: 300 } },
    sm: { gif: { url: "https://static.klipy.com/small.gif", width: 200, height: 150 } },
  },
};

it("adds a picked GIF as a ready image node with the original URL", () => {
  const { result } = renderHook(() => useImageAttachments());

  act(() => result.current.addGif(gif));

  expect(result.current.ready).toBe(true);
  expect(result.current.attachments[0]?.uri).toBe(gif.file.sm.gif.url);
  expect(result.current.buildImageNodes()).toEqual([
    {
      attrs: {
        alt: "Hello",
        blurhash: null,
        height: 300,
        id: null,
        src: gif.file.hd.gif.url,
        title: null,
        width: 400,
      },
      type: "image",
    },
  ]);
});
