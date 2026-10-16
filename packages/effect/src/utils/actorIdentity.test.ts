import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { UNKNOWN_MEMBER_NAME } from "#utils/userDisplayName";
import {
  ActorAvatar,
  actorDisplayName,
  actorIdentity,
  appStreamAvatar,
  hasActorIdentitySource,
} from "./actorIdentity";

const memberActor = {
  id: "actor-member",
  kind: "member" as const,
  displayName: null,
  avatarUrl: null,
  member: {
    id: "member-1",
    userId: "user-1",
    user: { firstName: "Ada", lastName: "Lovelace", name: null, image: null },
  },
  appStream: null,
};

const appStream = {
  id: "stream-1",
  name: "Deploy bot",
  avatarKey: null,
  avatarUrl: null,
  avatarToolkitSlug: null,
};

const appActor = {
  id: "actor-app",
  kind: "app" as const,
  displayName: null,
  avatarUrl: null,
  member: null,
  appStream,
};

const agentActor = {
  id: "reintersect",
  kind: "agent" as const,
  displayName: null,
  avatarUrl: null,
  member: null,
  appStream: null,
};

describe("actorIdentity for members", () => {
  it("joins first and last names and keeps the first name", () => {
    const identity = actorIdentity(memberActor);

    expect(identity.name).toBe("Ada Lovelace");
    expect(identity.firstName).toBe("Ada");
    expect(identity.memberId).toStrictEqual(Option.some("member-1"));
    expect(identity.userId).toStrictEqual(Option.some("user-1"));
    expect(identity.avatar).toStrictEqual(Option.none());
    expect(identity.appStream).toStrictEqual(Option.none());
  });

  it("prefers the canonical user name and falls back to it for the first name", () => {
    const identity = actorIdentity({
      ...memberActor,
      member: { id: "member-1", user: { name: " Countess ", firstName: null, lastName: null } },
    });

    expect(identity.name).toBe("Countess");
    expect(identity.firstName).toBe("Countess");
    expect(identity.userId).toStrictEqual(Option.none());
  });

  it("maps the user image to a storage key", () => {
    const identity = actorIdentity({
      ...memberActor,
      member: { ...memberActor.member, user: { ...memberActor.member.user, image: "avatars/ada" } },
    });

    expect(identity.avatar).toStrictEqual(
      Option.some(ActorAvatar.StorageKey({ key: "avatars/ada" })),
    );
  });
});

describe("actorIdentity for apps", () => {
  it("uses the stream name for the default persona", () => {
    const identity = actorIdentity(appActor);

    expect(identity.name).toBe("Deploy bot");
    expect(identity.firstName).toBe("Deploy bot");
    expect(identity.memberId).toStrictEqual(Option.none());
    expect(identity.userId).toStrictEqual(Option.none());
    expect(identity.avatar).toStrictEqual(Option.none());
    expect(identity.appStream).toStrictEqual(Option.some({ id: "stream-1", name: "Deploy bot" }));
  });

  it("prefers the stream avatar key over its url and toolkit", () => {
    const identity = actorIdentity({
      ...appActor,
      appStream: {
        ...appStream,
        avatarKey: "streams/key",
        avatarUrl: "https://example.com/a.png",
        avatarToolkitSlug: "github",
      },
    });

    expect(identity.avatar).toStrictEqual(
      Option.some(ActorAvatar.StorageKey({ key: "streams/key" })),
    );
  });

  it("prefers the stream avatar url over its toolkit", () => {
    const identity = actorIdentity({
      ...appActor,
      appStream: {
        ...appStream,
        avatarUrl: "https://example.com/a.png",
        avatarToolkitSlug: "github",
      },
    });

    expect(identity.avatar).toStrictEqual(
      Option.some(ActorAvatar.Url({ url: "https://example.com/a.png" })),
    );
  });

  it("falls back to the toolkit logo", () => {
    const identity = actorIdentity({
      ...appActor,
      appStream: { ...appStream, avatarToolkitSlug: "github" },
    });

    expect(identity.avatar).toStrictEqual(Option.some(ActorAvatar.Toolkit({ slug: "github" })));
  });

  it("applies persona overrides ahead of the stream identity", () => {
    const identity = actorIdentity({
      ...appActor,
      displayName: "  Release notes ",
      avatarUrl: "https://example.com/persona.png",
      appStream: { ...appStream, avatarKey: "streams/key" },
    });

    expect(identity.name).toBe("Release notes");
    expect(identity.firstName).toBe("Release notes");
    expect(identity.avatar).toStrictEqual(
      Option.some(ActorAvatar.Url({ url: "https://example.com/persona.png" })),
    );
    expect(identity.appStream).toStrictEqual(Option.some({ id: "stream-1", name: "Deploy bot" }));
  });

  it("ignores a blank persona name", () => {
    expect(actorIdentity({ ...appActor, displayName: "  " }).name).toBe("Deploy bot");
  });
});

const installedAppActor = {
  id: "actor-install",
  kind: "app" as const,
  displayName: "Old name",
  avatarUrl: null,
  member: null,
  appStream: null,
  appInstall: {
    app: { id: "app-1", name: "Acme Deploys", slug: "acme-deploys", iconAssetId: null },
  },
};

describe("actorIdentity for installed apps", () => {
  it("uses the current app name and no stream", () => {
    const identity = actorIdentity(installedAppActor);

    expect(identity).toMatchObject({ id: "actor-install", kind: "app", name: "Acme Deploys" });
    expect(identity.firstName).toBe("Acme Deploys");
    expect(identity.appStream).toStrictEqual(Option.none());
    expect(identity.app).toStrictEqual(Option.some({ id: "app-1", name: "Acme Deploys" }));
    expect(identity.memberId).toStrictEqual(Option.none());
    expect(identity.avatar).toStrictEqual(Option.none());
  });

  it("maps the app icon to a storage key", () => {
    const identity = actorIdentity({
      ...installedAppActor,
      appInstall: {
        app: { ...installedAppActor.appInstall.app, iconAssetId: "appIcons/app-1/icon.png" },
      },
    });

    expect(identity.avatar).toStrictEqual(
      Option.some(ActorAvatar.StorageKey({ key: "appIcons/app-1/icon.png" })),
    );
  });

  it("keeps the stream identity for app stream personas", () => {
    expect(actorIdentity(appActor).app).toStrictEqual(Option.none());
    expect(actorDisplayName(installedAppActor)).toBe("Acme Deploys");
  });
});

describe("actorIdentity for the circle agent", () => {
  it("falls back to the product name with no member, user, avatar or stream", () => {
    const identity = actorIdentity(agentActor);

    expect(identity.kind).toBe("agent");
    expect(identity.name).toBe("Reintersect");
    expect(identity.firstName).toBe("Reintersect");
    expect(identity.memberId).toStrictEqual(Option.none());
    expect(identity.userId).toStrictEqual(Option.none());
    expect(identity.avatar).toStrictEqual(Option.none());
    expect(identity.appStream).toStrictEqual(Option.none());
  });

  it("uses a trimmed display name when present", () => {
    const identity = actorIdentity({ ...agentActor, displayName: "  Circle helper " });

    expect(identity.name).toBe("Circle helper");
    expect(identity.firstName).toBe("Circle helper");
  });

  it("ignores a blank display name and any avatar url", () => {
    const identity = actorIdentity({
      ...agentActor,
      displayName: "  ",
      avatarUrl: "https://example.com/agent.png",
    });

    expect(identity.name).toBe("Reintersect");
    expect(identity.avatar).toStrictEqual(Option.none());
  });
});

describe("actorIdentity defects", () => {
  it("throws for a member actor without a member", () => {
    expect(() => actorIdentity({ ...memberActor, member: null })).toThrow(
      "Member actor actor-member has no member row",
    );
  });

  it("throws for an app actor without a stream or an install", () => {
    expect(() => actorIdentity({ ...appActor, appStream: null })).toThrow(
      "App actor actor-app has no app stream or app install row",
    );
    expect(() =>
      actorIdentity({ ...appActor, appStream: null, appInstall: { app: null } }),
    ).toThrow("App actor actor-app has no app stream or app install row");
  });
});

describe("actorDisplayName", () => {
  it("returns the resolved name", () => {
    expect(actorDisplayName(appActor)).toBe("Deploy bot");
    expect(actorDisplayName(agentActor)).toBe("Reintersect");
  });

  it("uses the default or caller-provided fallback for a missing actor", () => {
    expect(actorDisplayName(null)).toBe("Unknown member");
    expect(actorDisplayName(undefined, "Former member")).toBe("Former member");
  });

  it("uses the fallback while the relation the kind needs has not synced", () => {
    expect(actorDisplayName({ ...memberActor, member: null })).toBe("Unknown member");
    expect(actorDisplayName({ ...appActor, appStream: undefined }, "Former member")).toBe(
      "Former member",
    );
    expect(actorDisplayName({ ...memberActor, member: { id: "member-1" } }, "")).toBe("");
    expect(actorDisplayName({ id: "imported", kind: "imported" }, "")).toBe("");
  });
});

describe("hasActorIdentitySource", () => {
  it("requires the relation that matches the kind", () => {
    expect(hasActorIdentitySource(memberActor)).toBe(true);
    expect(hasActorIdentitySource(appActor)).toBe(true);
    expect(hasActorIdentitySource(agentActor)).toBe(true);
    expect(hasActorIdentitySource({ ...memberActor, member: null })).toBe(false);
    expect(hasActorIdentitySource({ ...appActor, appStream: null })).toBe(false);
    expect(hasActorIdentitySource({ ...memberActor, member: null, appStream })).toBe(false);
    expect(hasActorIdentitySource(installedAppActor)).toBe(true);
    expect(hasActorIdentitySource({ ...installedAppActor, appInstall: { app: null } })).toBe(false);
  });
});

describe("appStreamAvatar", () => {
  it("prefers the storage key, then the url, then the toolkit", () => {
    const stream = {
      avatarKey: "streams/key",
      avatarUrl: "https://example.com/logo.png",
      avatarToolkitSlug: "github",
    };

    expect(appStreamAvatar(stream)).toStrictEqual(
      Option.some(ActorAvatar.StorageKey({ key: "streams/key" })),
    );
    expect(appStreamAvatar({ ...stream, avatarKey: null })).toStrictEqual(
      Option.some(ActorAvatar.Url({ url: "https://example.com/logo.png" })),
    );
    expect(appStreamAvatar({ avatarToolkitSlug: "github" })).toStrictEqual(
      Option.some(ActorAvatar.Toolkit({ slug: "github" })),
    );
  });

  it("skips blank values and returns none without any avatar", () => {
    expect(
      appStreamAvatar({ avatarKey: "  ", avatarUrl: "", avatarToolkitSlug: " github " }),
    ).toStrictEqual(Option.some(ActorAvatar.Toolkit({ slug: "github" })));
    expect(appStreamAvatar({ avatarKey: null, avatarUrl: undefined })).toStrictEqual(Option.none());
  });
});

describe("actorIdentity for imported people", () => {
  it("uses the display name and the re-hosted picture without a member or a stream", () => {
    const identity = actorIdentity({
      id: "actor-imported",
      kind: "imported",
      displayName: "  Ada Lovelace ",
      avatarUrl: "https://cdn.example.test/ada.png",
    });

    expect(identity).toMatchObject({
      kind: "imported",
      name: "Ada Lovelace",
      firstName: "Ada Lovelace",
    });
    expect(identity.memberId).toStrictEqual(Option.none());
    expect(identity.appStream).toStrictEqual(Option.none());
    expect(identity.avatar).toStrictEqual(
      Option.some(ActorAvatar.Url({ url: "https://cdn.example.test/ada.png" })),
    );
    expect(hasActorIdentitySource({ id: "actor-imported", kind: "imported" })).toBe(true);
  });

  it("falls back to the unknown member name without a display name", () => {
    expect(actorIdentity({ id: "actor-blank", kind: "imported", displayName: "  " }).name).toBe(
      UNKNOWN_MEMBER_NAME,
    );
  });
});

describe("actorIdentity for external people", () => {
  const slackPeer = { kind: "slack" as const, displayName: "Rocicorp", avatarUrl: null };

  it("uses the display name, picture and the workspace the person belongs to", () => {
    const identity = actorIdentity({
      id: "actor-external",
      kind: "external",
      displayName: " Aaron Boodman ",
      avatarUrl: "https://avatars.slack-edge.test/aaron.png",
      externalWorkspaceName: " Rocicorp HQ ",
      sourcePeer: slackPeer,
    });

    expect(identity).toMatchObject({
      kind: "external",
      name: "Aaron Boodman",
      firstName: "Aaron Boodman",
    });
    expect(identity.memberId).toStrictEqual(Option.none());
    expect(identity.userId).toStrictEqual(Option.none());
    expect(identity.appStream).toStrictEqual(Option.none());
    expect(identity.avatar).toStrictEqual(
      Option.some(ActorAvatar.Url({ url: "https://avatars.slack-edge.test/aaron.png" })),
    );
    expect(identity.external).toStrictEqual(
      Option.some({ workspaceName: "Rocicorp HQ", peerKind: "slack" }),
    );
  });

  it("falls back to the peer name for the workspace and to the unknown member name", () => {
    const identity = actorIdentity({
      id: "actor-external",
      kind: "external",
      displayName: null,
      externalWorkspaceName: "  ",
      sourcePeer: { kind: "reintersect", displayName: "Acme", avatarUrl: "https://acme.test/a" },
    });

    expect(identity.name).toBe(UNKNOWN_MEMBER_NAME);
    expect(identity.avatar).toStrictEqual(Option.none());
    expect(identity.external).toStrictEqual(
      Option.some({ workspaceName: "Acme", peerKind: "reintersect" }),
    );
  });

  it("resolves without an origin while the peer has not synced", () => {
    const actor = { id: "actor-external", kind: "external" as const, displayName: "Aaron" };

    expect(hasActorIdentitySource(actor)).toBe(true);
    expect(actorIdentity(actor).external).toStrictEqual(Option.none());
    expect(actorDisplayName(actor)).toBe("Aaron");
  });

  it("has no external origin for other kinds", () => {
    expect(actorIdentity(memberActor).external).toStrictEqual(Option.none());
    expect(actorIdentity(appActor).external).toStrictEqual(Option.none());
  });
});
