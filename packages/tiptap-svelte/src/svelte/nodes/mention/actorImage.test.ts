import { describe, expect, it } from "vitest";
import { actorImageUrl } from "./actorImage";

const imageResolver = (image?: string | null) =>
  image ? `https://apollo.test/${image}` : undefined;

const toolkitLogoResolver = (slug: string) => `https://api.test/toolkit-logo/${slug}`;

const appActor = (appStream: {
  avatarKey?: string | null;
  avatarUrl?: string | null;
  avatarToolkitSlug?: string | null;
}) => ({
  id: "actor-app",
  kind: "app" as const,
  appStream: { id: "stream-1", name: "Deploys", ...appStream },
});

describe("actorImageUrl", () => {
  it("resolves a member image through the image resolver", () => {
    const actor = {
      id: "member-1",
      kind: "member" as const,
      member: { id: "member-1", user: { image: "users/ada.png" } },
    };

    expect(actorImageUrl(actor, { imageResolver })).toBe("https://apollo.test/users/ada.png");
  });

  it("resolves an app avatar key through the image resolver", () => {
    expect(actorImageUrl(appActor({ avatarKey: "streams/logo.png" }), { imageResolver })).toBe(
      "https://apollo.test/streams/logo.png",
    );
  });

  it("passes an app avatar url through", () => {
    expect(
      actorImageUrl(appActor({ avatarUrl: "https://cdn.test/logo.png" }), { imageResolver }),
    ).toBe("https://cdn.test/logo.png");
  });

  it("resolves a toolkit avatar through the toolkit logo resolver", () => {
    expect(
      actorImageUrl(appActor({ avatarToolkitSlug: "github" }), {
        imageResolver,
        toolkitLogoResolver,
      }),
    ).toBe("https://api.test/toolkit-logo/github");
  });

  it("leaves toolkit avatars without a resolver and missing actors unresolved", () => {
    expect(
      actorImageUrl(appActor({ avatarToolkitSlug: "github" }), { imageResolver }),
    ).toBeUndefined();
    expect(actorImageUrl(null, { imageResolver, toolkitLogoResolver })).toBeUndefined();
  });
});
