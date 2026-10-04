import { describe, expect, it } from "vitest";
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH, SHARED_ROBOTS } from "$lib/constants";
import { connectMetaTags, connectTitleMeta } from "./connectMeta";

const OPTIONS = {
  title: "Invite from Northwind",
  description: "Mara Quinn from Northwind invited you to connect.",
  type: "website",
  shareOrigin: "https://shared.reintersect.test/",
  pagePath: "/connect/join/invite_token-1",
  imagePath: "/connect/join/invite_token-1/og.png",
  imageAlt: "Invitation from Northwind",
} as const;

describe("connectMetaTags", () => {
  it("puts the page and its card on the share origin, never indexed", () => {
    const meta = connectMetaTags(OPTIONS);

    expect(meta).toMatchObject({
      title: "Invite from Northwind",
      canonical: "https://shared.reintersect.test/connect/join/invite_token-1",
      robots: SHARED_ROBOTS,
      openGraph: {
        url: "https://shared.reintersect.test/connect/join/invite_token-1",
        type: "website",
        title: "Invite from Northwind",
        images: [
          {
            url: "https://shared.reintersect.test/connect/join/invite_token-1/og.png",
            width: OG_IMAGE_WIDTH,
            height: OG_IMAGE_HEIGHT,
            alt: "Invitation from Northwind",
          },
        ],
      },
      twitter: {
        cardType: "summary_large_image",
        image: "https://shared.reintersect.test/connect/join/invite_token-1/og.png",
        imageAlt: "Invitation from Northwind",
      },
    });
  });

  it("keeps the card title when the document title differs", () => {
    const meta = connectMetaTags({ ...OPTIONS, pageTitle: "Invite from Northwind | Reintersect" });

    expect(meta.title).toBe("Invite from Northwind | Reintersect");
    expect(meta.openGraph.title).toBe("Invite from Northwind");
    expect(meta.twitter.title).toBe("Invite from Northwind");
  });
});

describe("connectTitleMeta", () => {
  it("names the page and keeps it out of search", () => {
    expect(connectTitleMeta("Connect | Reintersect")).toStrictEqual({
      title: "Connect | Reintersect",
      robots: SHARED_ROBOTS,
    });
  });
});
