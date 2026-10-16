import { m } from "@reintersect/copy/messages";
import { describe, expect, it, vi } from "vitest";
import { actorAvatarUrl, actorIdentity, isOwnedBy } from "./actorIdentity";

vi.mock("$lib/utils", () => ({
  wrapApollo: (key?: string | null) => (key ? `https://apollo.test/${key}` : undefined),
}));

const MEMBER_ACTOR = {
  id: "member-1",
  kind: "member" as const,
  member: {
    id: "member-1",
    subtitle: "Design lead",
    user: {
      id: "user-1",
      name: "Ada Lovelace",
      firstName: "Ada",
      lastName: "Lovelace",
      image: "avatars/ada.png",
    },
  },
};

const APP_STREAM = { id: "stream-1", name: "GitHub" };

interface AppActorOverrides {
  readonly displayName?: string | null;
  readonly avatarUrl?: string | null;
  readonly appStream?: {
    readonly avatarKey?: string | null;
    readonly avatarUrl?: string | null;
    readonly avatarToolkitSlug?: string | null;
    readonly revokedAt?: number | null;
  };
}

const appActor = (overrides: AppActorOverrides) => ({
  id: "app-actor-1",
  kind: "app" as const,
  displayName: overrides.displayName,
  avatarUrl: overrides.avatarUrl,
  appStream: { ...APP_STREAM, ...overrides.appStream },
});

describe("actorIdentity for a missing actor", () => {
  it.each([null, undefined])("resolves %s to the unknown member on the fallback id", (actor) => {
    expect(actorIdentity(actor, { fallbackId: "fallback-1", teamSlug: "design" })).toEqual({
      kind: "member",
      id: "fallback-1",
      name: undefined,
      subtitle: null,
      avatarId: "fallback-1",
      user: null,
      href: "/people/fallback-1",
    });
  });
});

describe("actorIdentity for a partially synced actor", () => {
  it.each([
    { label: "member without its member row", actor: { id: "member-3", kind: "member" as const } },
    {
      label: "app without its stream row",
      actor: {
        id: "app-actor-2",
        kind: "app" as const,
        displayName: "Deploy bot",
        appStream: null,
      },
    },
  ])("resolves the $label to the unknown member on the fallback id", ({ actor }) => {
    expect(actorIdentity(actor, { fallbackId: "fallback-1", teamSlug: "design" })).toEqual({
      kind: "member",
      id: "fallback-1",
      name: undefined,
      subtitle: null,
      avatarId: "fallback-1",
      user: null,
      href: "/people/fallback-1",
    });
  });
});

describe("actorIdentity for members", () => {
  it.each([
    {},
    { name: "", firstName: "", lastName: "" },
    { name: "  ", firstName: " ", lastName: null },
  ])("uses the member label for a loaded nameless profile (%j)", (user) => {
    expect(
      actorIdentity(
        { id: "member-2", kind: "member", member: { id: "member-2", user } },
        { fallbackId: "fallback-1" },
      ).name,
    ).toBe(m.common_labels_member());
  });

  it("keeps the member id, subtitle and user", () => {
    expect(actorIdentity(MEMBER_ACTOR, { fallbackId: "fallback-1" })).toEqual({
      kind: "member",
      id: "member-1",
      name: "Ada Lovelace",
      subtitle: "Design lead",
      avatarId: "member-1",
      user: MEMBER_ACTOR.member.user,
      href: "/people/member-1",
    });
  });

  it("returns null subtitle and user when the member has neither", () => {
    const identity = actorIdentity(
      { id: "member-2", kind: "member", member: { id: "member-2", subtitle: null, user: null } },
      { fallbackId: "fallback-1" },
    );

    expect(identity).toMatchObject({
      kind: "member",
      avatarId: "member-2",
      subtitle: null,
      user: null,
      name: undefined,
    });
  });
});

describe("actorIdentity for apps", () => {
  it("uses the stream as the default persona without a subtitle", () => {
    expect(actorIdentity(appActor({}), { fallbackId: "fallback-1", teamSlug: "design" })).toEqual({
      kind: "app",
      id: "app-actor-1",
      name: "GitHub",
      subtitle: null,
      avatarId: "app-actor-1",
      avatar: { kind: "glyph" },
      streamId: "stream-1",
      streamName: "GitHub",
      appId: null,
      revoked: false,
      href: "/circles/design/app-streams?stream=stream-1",
    });
  });

  it("resolves an installed app by its current name and icon", () => {
    const installed = {
      id: "app-actor-2",
      kind: "app" as const,
      displayName: "Old name",
      appStream: null,
      appInstall: {
        app: { id: "app-1", name: "Acme Deploys", iconAssetId: "appIcons/app-1/icon.png" },
      },
    };

    expect(actorIdentity(installed, { fallbackId: "f", teamSlug: "design" })).toMatchObject({
      kind: "app",
      id: "app-actor-2",
      name: "Acme Deploys",
      subtitle: null,
      appId: "app-1",
      streamId: null,
      avatar: { kind: "image" },
      href: undefined,
    });
    expect(
      actorIdentity({ ...installed, appInstall: { app: null } }, { fallbackId: "f" }),
    ).toMatchObject({ kind: "member", id: "f" });
  });

  it("names the stream in the subtitle when the persona overrides the name", () => {
    expect(
      actorIdentity(appActor({ displayName: "dependabot" }), { fallbackId: "f" }),
    ).toMatchObject({
      name: "dependabot",
      subtitle: "GitHub",
    });
  });

  it("omits the subtitle when the persona repeats the stream name", () => {
    expect(actorIdentity(appActor({ displayName: "GitHub" }), { fallbackId: "f" })).toMatchObject({
      name: "GitHub",
      subtitle: null,
    });
  });

  it.each(["", "  "])("omits the subtitle when the stream name is blank (%j)", (name) => {
    expect(
      actorIdentity(
        { ...appActor({ displayName: "Deploy bot" }), appStream: { id: "stream-1", name } },
        { fallbackId: "f" },
      ),
    ).toMatchObject({ kind: "app", name: "Deploy bot", subtitle: null });
  });

  it("omits href without a team slug", () => {
    expect(actorIdentity(appActor({}), { fallbackId: "f" })).toMatchObject({ href: undefined });
  });

  it("marks revoked streams", () => {
    expect(
      actorIdentity(appActor({ appStream: { revokedAt: 1_700_000_000_000 } }), { fallbackId: "f" }),
    ).toMatchObject({ revoked: true });
  });

  it.each([
    {
      label: "persona avatar url first",
      actor: appActor({
        avatarUrl: "https://example.com/persona.png",
        appStream: { avatarKey: "streams/key.png", avatarToolkitSlug: "github" },
      }),
      avatar: { kind: "image", url: "https://example.com/persona.png" },
    },
    {
      label: "stream storage key through apollo",
      actor: appActor({
        appStream: { avatarKey: "streams/key.png", avatarUrl: "https://example.com/stream.png" },
      }),
      avatar: { kind: "image", url: "https://apollo.test/streams/key.png" },
    },
    {
      label: "stream avatar url before toolkit",
      actor: appActor({
        appStream: { avatarUrl: "https://example.com/stream.png", avatarToolkitSlug: "github" },
      }),
      avatar: { kind: "image", url: "https://example.com/stream.png" },
    },
    {
      label: "toolkit slug",
      actor: appActor({ appStream: { avatarToolkitSlug: "github" } }),
      avatar: { kind: "toolkit", slug: "github" },
    },
    {
      label: "glyph for blank values",
      actor: appActor({ avatarUrl: "  ", appStream: { avatarKey: "", avatarToolkitSlug: " " } }),
      avatar: { kind: "glyph" },
    },
  ])("resolves the $label", ({ actor, avatar }) => {
    expect(actorIdentity(actor, { fallbackId: "f" })).toMatchObject({ kind: "app", avatar });
  });
});

describe("actorIdentity for the agent", () => {
  it("resolves to the agent identity named by the catalog, without a link or subtitle", () => {
    expect(
      actorIdentity(
        { id: "reintersect", kind: "agent", member: null, appStream: null },
        { fallbackId: "fallback-1", teamSlug: "design" },
      ),
    ).toEqual({
      kind: "agent",
      id: "reintersect",
      name: m.common_labels_reintersect(),
      subtitle: null,
      avatarId: "reintersect",
      href: undefined,
    });
  });

  it("does not treat an agent without a member or app stream as an unknown member", () => {
    expect(
      actorIdentity({ id: "reintersect", kind: "agent" }, { fallbackId: "fallback-1" }),
    ).toMatchObject({ kind: "agent", id: "reintersect" });
  });
});

describe("isOwnedBy", () => {
  it.each([
    { authorId: "member-1", memberId: "member-1", owned: true },
    { authorId: "member-1", memberId: "member-2", owned: false },
    { authorId: null, memberId: "member-1", owned: false },
    { authorId: "member-1", memberId: undefined, owned: false },
    { authorId: null, memberId: null, owned: false },
    { authorId: undefined, memberId: undefined, owned: false },
  ])("returns $owned for $authorId and $memberId", ({ authorId, memberId, owned }) => {
    expect(isOwnedBy(authorId, memberId)).toBe(owned);
  });
});

describe("actorAvatarUrl", () => {
  const toolkitLogoUrl = (slug: string) => `https://api.test/toolkit-logo/${slug}`;

  it.each([
    {
      label: "image url",
      avatar: { kind: "image" as const, url: "https://example.com/a.png" },
      url: "https://example.com/a.png",
    },
    {
      label: "toolkit logo",
      avatar: { kind: "toolkit" as const, slug: "github" },
      url: "https://api.test/toolkit-logo/github",
    },
    { label: "glyph", avatar: { kind: "glyph" as const }, url: undefined },
    { label: "external initials", avatar: { kind: "initials" as const }, url: undefined },
  ])("maps the $label", ({ avatar, url }) => {
    expect(actorAvatarUrl(avatar, toolkitLogoUrl)).toBe(url);
  });
});

describe("actorIdentity for imported people", () => {
  it("keeps the display name and picture without a member, stream or link", () => {
    const identity = actorIdentity(
      {
        id: "actor-imported",
        kind: "imported",
        displayName: "Ada Lovelace",
        avatarUrl: "https://cdn.example.test/ada.png",
        member: null,
        appStream: null,
      },
      { fallbackId: "actor-imported", teamSlug: "eng" },
    );

    expect(identity).toStrictEqual({
      kind: "imported",
      id: "actor-imported",
      name: "Ada Lovelace",
      subtitle: null,
      avatarId: "actor-imported",
      avatar: { kind: "image", url: "https://cdn.example.test/ada.png" },
      href: undefined,
    });
  });
});

describe("actorIdentity for external people", () => {
  it("names the Slack workspace in the subtitle and keeps the Slack picture", () => {
    const identity = actorIdentity(
      {
        id: "actor-external",
        kind: "external",
        displayName: "Aaron Boodman",
        avatarUrl: "https://avatars.slack-edge.test/aaron.png",
        externalWorkspaceName: "Rocicorp",
        sourcePeer: { kind: "slack", displayName: "Rocicorp HQ", avatarUrl: null },
      },
      { fallbackId: "actor-external", teamSlug: "eng" },
    );

    expect(identity).toStrictEqual({
      kind: "external",
      id: "actor-external",
      name: "Aaron Boodman",
      subtitle: "Rocicorp · Slack",
      avatarId: "actor-external",
      avatar: { kind: "image", url: "https://avatars.slack-edge.test/aaron.png" },
      workspaceName: "Rocicorp",
      peerKind: "slack",
      href: undefined,
    });
  });

  it("names the Discord server in the subtitle for a Discord person", () => {
    const identity = actorIdentity(
      {
        id: "actor-discord",
        kind: "external",
        displayName: "Gavin Belson",
        avatarUrl: null,
        externalWorkspaceName: "Hooli",
        sourcePeer: { kind: "discord", displayName: "Hooli", avatarUrl: null },
      },
      { fallbackId: "actor-discord", teamSlug: "eng" },
    );

    expect(identity).toMatchObject({
      kind: "external",
      subtitle: "Hooli · Discord",
      workspaceName: "Hooli",
      peerKind: "discord",
    });
  });

  it("uses the peer workspace name and initials for a Reintersect peer without a picture", () => {
    const identity = actorIdentity(
      {
        id: "actor-external",
        kind: "external",
        displayName: "Wile Coyote",
        sourcePeer: { kind: "reintersect", displayName: "Acme", avatarUrl: null },
      },
      { fallbackId: "actor-external" },
    );

    expect(identity).toMatchObject({
      kind: "external",
      subtitle: "Acme",
      avatar: { kind: "initials" },
      workspaceName: "Acme",
      peerKind: "reintersect",
    });
  });

  it("resolves without an origin while the peer has not synced", () => {
    const identity = actorIdentity(
      { id: "actor-external", kind: "external", displayName: "Aaron", sourcePeer: null },
      { fallbackId: "fallback-1" },
    );

    expect(identity).toMatchObject({
      kind: "external",
      id: "actor-external",
      subtitle: null,
      workspaceName: null,
      peerKind: null,
    });
  });

  it("is never owned by the viewer", () => {
    expect(isOwnedBy("actor-external", "member-1")).toBe(false);
  });
});
