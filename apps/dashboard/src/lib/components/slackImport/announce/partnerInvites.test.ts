import { describe, expect, it } from "vitest";
import { partnersRow } from "$lib/components/slackImport/partners/partnersStoryFixtures";
import {
  inviteChannelIds,
  partnerInvites,
  previewParts,
  strandedInviteFailures,
} from "./partnerInvites";

describe("partnerInvites", () => {
  it("invites only offered channels that stayed connected", () => {
    const invites = partnerInvites(
      partnersRow({
        wizardStep: "announce",
        connected: ["ext-globex-launch", "ext-initech-pilot"],
      }),
    );

    expect(invites.map(({ id }) => id)).toEqual(["ext-globex-launch", "ext-initech-pilot"]);
  });
});

describe("inviteChannelIds", () => {
  it("skips unticked channels and channels that already have an invite", () => {
    const invites = partnerInvites(
      partnersRow({ wizardStep: "announce", posted: ["ext-hooli-billing"] }),
    );

    expect(inviteChannelIds(invites, new Set())).toEqual([
      "ext-globex-launch",
      "ext-initech-pilot",
    ]);
    expect(inviteChannelIds(invites, new Set(["ext-initech-pilot"]))).toEqual([
      "ext-globex-launch",
    ]);
  });
});

describe("previewParts", () => {
  it("marks the link placeholder inside the message", () => {
    expect(previewParts("Set it up here: invite link", "invite link")).toEqual([
      { kind: "text", text: "Set it up here: " },
      { kind: "link", text: "invite link" },
    ]);
  });

  it("keeps a message without the placeholder as plain text", () => {
    expect(previewParts("Hello", "invite link")).toEqual([{ kind: "text", text: "Hello" }]);
  });
});

describe("strandedInviteFailures", () => {
  const LABELS = new Map([
    ["ext-globex-launch", "#ext-globex-launch"],
    ["ext-initech-pilot", "#ext-initech-pilot"],
  ]);

  it("names the partner invites that failed once something posted and the step moved on", () => {
    expect(
      strandedInviteFailures(
        [
          { channelId: "general", outcome: "posted" },
          { channelId: "ext-globex-launch", outcome: "not_in_channel" },
          { channelId: "ext-initech-pilot", outcome: "posted" },
        ],
        LABELS,
      ),
    ).toEqual(["#ext-globex-launch"]);
  });

  it("leaves failures to the step when nothing posted", () => {
    expect(
      strandedInviteFailures(
        [
          { channelId: "general", outcome: "restricted" },
          { channelId: "ext-globex-launch", outcome: "failed" },
        ],
        LABELS,
      ),
    ).toEqual([]);
  });

  it("ignores a failed announcement channel", () => {
    expect(
      strandedInviteFailures(
        [
          { channelId: "general", outcome: "is_archived" },
          { channelId: "ext-initech-pilot", outcome: "posted" },
        ],
        LABELS,
      ),
    ).toEqual([]);
  });
});
