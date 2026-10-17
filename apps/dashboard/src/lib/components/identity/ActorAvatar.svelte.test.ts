import { cleanup, render, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAvatarSrcset } from "$lib/attachments/imageSources";
import ReactionActorAvatar from "$lib/components/reactions/ReactionActorAvatar.svelte";
import { actorIdentity } from "$lib/identity/actorIdentity";
import { wrapApollo } from "$lib/utils";
import ActorAvatar from "./ActorAvatar.svelte";

const USER = {
  id: "identity-ada",
  firstName: "Ada",
  lastName: "Byrne",
  image: "avatars/identity-ada.png",
  imageTransformedAt: 1_760_000_000_000,
};

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({ current: { user: USER } }),
}));

vi.mock("$lib/components/identity", async () => ({
  ActorAvatar: (await import("./ActorAvatar.svelte")).default,
}));

afterEach(cleanup);

describe("member avatar variants", () => {
  it("keeps metadata through actor identity and the shared row avatar", async () => {
    const identity = actorIdentity(
      { id: "actor-ada", kind: "member", member: { id: "member-ada", user: USER } },
      { fallbackId: "member-ada" },
    );
    const { container } = render(ActorAvatar, { identity, sizes: "24px", class: "size-6" });

    await waitFor(() => {
      const image = container.querySelector("img");

      expect(image?.getAttribute("srcset")).toBe(buildAvatarSrcset(USER));
      expect(image?.getAttribute("sizes")).toBe("24px");
    });
  });

  it.each(["supplied", "queried"])(
    "keeps %s reaction actor metadata through AvatarWrapper",
    async (source) => {
      const { container } = render(ReactionActorAvatar, {
        memberId: "member-ada",
        user: source === "supplied" ? USER : undefined,
        sizes: "16px",
        class: "size-4",
      });

      await waitFor(() => {
        const image = container.querySelector("img");

        expect(image?.getAttribute("srcset")).toBe(buildAvatarSrcset(USER));
        expect(image?.getAttribute("sizes")).toBe("16px");
      });
    },
  );
});

it("passes the app-stream transform stamp and exact rendered size to AppStreamAvatar", () => {
  const identity = actorIdentity(
    {
      id: "app-actor",
      kind: "app",
      appStream: {
        id: "app-stream",
        name: "Deploys",
        avatarKey: "streams/deploys.png",
        avatarTransformedAt: 1_760_000_000_000,
      },
    },
    { fallbackId: "f" },
  );
  const { container } = render(ActorAvatar, { identity, sizes: "16px", class: "size-4" });
  const image = container.querySelector("img");

  expect(image?.getAttribute("srcset")).toBe(
    buildAvatarSrcset({ image: "streams/deploys.png", imageTransformedAt: 1_760_000_000_000 }),
  );
  expect(image?.getAttribute("sizes")).toBe("16px");
});

describe("installed app icon variants", () => {
  const stream = {
    id: "installed-stream",
    name: "Deploys",
    avatarKey: "appIcons/current.png",
    avatarTransformedAt: 1_760_000_000_000,
  };

  it.each([
    {
      label: "matching ready stream",
      appStream: stream,
      iconAssetId: stream.avatarKey,
      ready: true,
    },
    {
      label: "changed icon before stream delivery",
      appStream: stream,
      iconAssetId: "appIcons/replacement.png",
      ready: false,
    },
    {
      label: "unready stream",
      appStream: { ...stream, avatarTransformedAt: null },
      iconAssetId: stream.avatarKey,
      ready: false,
    },
    { label: "non-stream icon", appStream: null, iconAssetId: stream.avatarKey, ready: false },
  ])("renders the $label at the requested size", async ({ appStream, iconAssetId, ready }) => {
    const identity = actorIdentity(
      {
        id: "installed-actor",
        kind: "app",
        appStream,
        appInstall: { app: { id: "installed-app", name: "Acme Deploys", iconAssetId } },
      },
      { fallbackId: "f" },
    );
    const { container } = render(ActorAvatar, { identity, sizes: "24px", class: "size-6" });

    expect(identity).toMatchObject({ kind: "app", appId: "installed-app" });
    await waitFor(() => {
      const image = container.querySelector("img");

      expect(image?.getAttribute("sizes")).toBe("24px");
      if (ready) {
        const srcset = buildAvatarSrcset({
          image: iconAssetId,
          imageTransformedAt: stream.avatarTransformedAt,
        });

        expect(image?.getAttribute("srcset")).toBe(srcset);
        expect(image?.getAttribute("src")).toBe(srcset?.split(" ")[0]);
      } else {
        expect(image?.getAttribute("src")).toBe(wrapApollo(iconAssetId));
        expect(image?.hasAttribute("srcset")).toBe(false);
      }
    });
  });
});
