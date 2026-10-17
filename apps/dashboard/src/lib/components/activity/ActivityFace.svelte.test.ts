import type { ActivityPersonView } from "./types";
import { cleanup, render, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { buildAvatarSrcset } from "$lib/attachments/imageSources";
import { wrapApollo } from "$lib/utils";
import ActivityFace from "./ActivityFace.svelte";

const PERSON: ActivityPersonView = {
  id: "activity-ada",
  name: "Ada Byrne",
  firstName: "Ada",
  image: "avatars/activity-ada.png",
  imageTransformedAt: 1_760_000_000_000,
};

afterEach(cleanup);

describe("ActivityFace", () => {
  it.each(["14px", "16px"])("uses transformed variants at %s", async (sizes) => {
    const { container } = render(ActivityFace, { person: PERSON, sizes });
    const srcset = buildAvatarSrcset({
      image: PERSON.image,
      imageTransformedAt: PERSON.imageTransformedAt,
    });

    await waitFor(() => {
      const image = container.querySelector("img");

      expect(srcset).toBeDefined();
      expect(image?.getAttribute("srcset")).toBe(srcset);
      expect(image?.getAttribute("src")).toBe(srcset?.split(" ")[0]);
      expect(image?.getAttribute("sizes")).toBe(sizes);
    });
  });

  it("keeps an untransformed image bare at the default 16px size", async () => {
    const person = { ...PERSON, image: "avatars/activity-unready.png", imageTransformedAt: null };
    const { container } = render(ActivityFace, { person });

    await waitFor(() => {
      const image = container.querySelector("img");

      expect(image?.getAttribute("src")).toBe(wrapApollo(person.image));
      expect(image?.hasAttribute("srcset")).toBe(false);
      expect(image?.getAttribute("sizes")).toBe("16px");
    });
  });

  it("does not manufacture variants for remote avatars", async () => {
    const person = { ...PERSON, image: "https://example.com/activity-remote.png" };
    const { container } = render(ActivityFace, { person });

    await waitFor(() => {
      const image = container.querySelector("img");

      expect(image?.getAttribute("src")).toBe(person.image);
      expect(image?.hasAttribute("srcset")).toBe(false);
    });
  });

  it("keeps the fallback for a missing photo", () => {
    const { container } = render(ActivityFace, { person: { ...PERSON, image: null } });

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[data-facehash]")).not.toBeNull();
  });
});
