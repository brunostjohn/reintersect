import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import { wrapApollo } from "$lib/utils";
import ProfilePhotoRow from "./ProfilePhotoRow.svelte";

vi.mock("@tanstack/svelte-query", () => ({
  createMutation: () => ({ isPending: false, isError: false, mutate: vi.fn() }),
}));
vi.mock("$lib/effect", () => ({ APIClient: {}, eq: {} }));

afterEach(cleanup);

const renderPhoto = (user: { image: string | null; imageTransformedAt?: number | Date | null }) =>
  render(ProfilePhotoRow, {
    props: { memberId: "member-1", user: { ...user, name: "Ada Lovelace" } },
    context: new Map([[Symbol.for("@reintersect/ui/server-faces"), true]]),
  });

test.each([0, 1_756_000_000_000, new Date(1_756_000_000_000)])(
  "uses transformed avatar sources for a 56px slot when readiness is %s",
  (imageTransformedAt) => {
    const { container } = renderPhoto({ image: "avatars/photo.png", imageTransformedAt });
    const img = container.querySelector("img");

    expect(img?.getAttribute("sizes")).toBe("56px");
    expect(img?.getAttribute("src")).toBe(wrapApollo("avatars/photo.png"));
    expect(img?.getAttribute("srcset")).toContain("photo.png__v/w64.webp 64w");
    expect(img?.getAttribute("srcset")).toContain("photo.png__v/w128.webp 128w");
    expect(img?.getAttribute("srcset")).toContain("photo.png__v/w256.webp 256w");
  },
);

test.each([null, undefined])(
  "does not request unready avatar variants: %s",
  (imageTransformedAt) => {
    const { container } = renderPhoto({ image: "avatars/pending.png", imageTransformedAt });
    const img = container.querySelector("img");

    expect(img?.getAttribute("src")).toBe(wrapApollo("avatars/pending.png"));
    expect(img?.hasAttribute("srcset")).toBe(false);
  },
);

test.each([
  "blob:https://app.example.com/avatar-preview",
  "data:image/png;base64,AAAA",
  "https://images.example.com/avatar.png?signature=unchanged",
])("preserves local and external avatar sources: %s", (image) => {
  const { container } = renderPhoto({ image, imageTransformedAt: 123 });
  const img = container.querySelector("img");

  expect(img?.getAttribute("src")).toBe(image);
  expect(img?.hasAttribute("srcset")).toBe(false);
});

test("falls back to the original avatar after a variant error", async () => {
  const { container } = renderPhoto({ image: "avatars/fallback.png", imageTransformedAt: 123 });
  const variant = container.querySelector("img");

  expect(variant).not.toBeNull();
  if (!variant) return;

  await fireEvent.error(variant);

  const original = container.querySelector("img");
  expect(original?.getAttribute("src")).toBe(wrapApollo("avatars/fallback.png"));
  expect(original?.hasAttribute("srcset")).toBe(false);
});

test("keeps the generated avatar when no photo exists", () => {
  const { container } = renderPhoto({ image: null, imageTransformedAt: null });

  expect(container.querySelector("img")).toBeNull();
});
