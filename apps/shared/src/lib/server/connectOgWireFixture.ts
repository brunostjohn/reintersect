import { guestRecapFixture } from "@reintersect/recap-svelte/fixtures";

export const CONNECT_FIXTURE_API_ORIGIN = "https://dev.api-internal.corp.reintersect.com";

export const CONNECT_FIXTURE_IDS = {
  connectionId: "cmconnect7k2m9x",
  key: "q3Vb8Zp1-xY_4mT0wLr9sKc2dNe7hJa5uGf6iOo8PzE",
  rotatedKey: "rotatedKey4m9xRotatedKey4m9xRotatedKey4m9xR",
  downKey: "downKey7k2m9xDownKey7k2m9xDownKey7k2m9xDown",
  postId: "post_importer",
  missingPostId: "post_gone",
  replyId: "reply_blockers",
  quietReplyId: "reply_photo",
  missingReplyId: "reply_gone",
  callId: "call_launch",
  missingCallId: "call_gone",
} as const;

export const CONNECT_FIXTURE_INVITES = {
  open: "inviteOpen7k2m9xInviteOpen7k2m9xInviteOpen7",
  noInviter: "inviteQuiet7k2m9xInviteQuiet7k2m9xInviteQu",
  expired: "inviteExpired7k2m9xInviteExpired7k2m9xInvi",
  consumed: "inviteUsed7k2m9xInviteUsed7k2m9xInviteUsed",
  revoked: "inviteCancel7k2m9xInviteCancel7k2m9xInvite",
  unknown: "inviteUnknown7k2m9xInviteUnknown7k2m9xInvi",
  down: "inviteDown7k2m9xInviteDown7k2m9xInviteDown7",
} as const;

const avatarPath = (actorId: string) => `/connect/avatar/${actorId}/avatarKey4m9x`;

export const CONNECT_FIXTURE_LOGOS = {
  host: "https://cdn.example.com/logos/acme.png",
  peer: "https://avatars.slack-edge.com/rocicorp_132.png",
} as const;

export const MARA_WIRE = {
  id: "actor_mara",
  name: "Mara Quinn",
  avatarUrl: avatarPath("actor_mara"),
  kind: "member",
  workspaceName: "Acme",
  peerKind: null,
} as const;

export const AARON_WIRE = {
  id: "actor_aaron",
  name: "Aaron Boodman",
  avatarUrl: null,
  kind: "external",
  workspaceName: "Rocicorp",
  peerKind: "slack",
} as const;

const DEV_WIRE = { ...MARA_WIRE, id: "actor_dev", name: "Dev Patel", avatarUrl: null };

const LENA_WIRE = { ...MARA_WIRE, id: "actor_lena", name: "Lena Ortiz", avatarUrl: null };

const SAM_WIRE = { ...AARON_WIRE, id: "actor_sam", name: "Sam Reyes" };

export const EMPTY_RESOURCES_WIRE = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  chat: {},
  screenStudio: {},
  calls: {},
  integrationBlocks: {},
};

const paragraphs = (...texts: ReadonlyArray<string>) => ({
  type: "doc",
  content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});

export const circleWire = () => ({
  connectionId: CONNECT_FIXTURE_IDS.connectionId,
  circleName: "Rocicorp",
  circleEmoji: "🤝",
  circleDescription: "Sync engine partnership: incidents, releases and the upgrade calendar.",
  bannerUrl: null,
  bannerSeed: "rocicorp",
  hostOrganizationId: "org_acme",
  hostWorkspaceName: "Acme",
  hostWorkspaceLogoUrl: CONNECT_FIXTURE_LOGOS.host,
  peers: [
    {
      id: "peer_slack",
      organizationId: null,
      name: "Rocicorp",
      kind: "slack",
      status: "active",
      avatarUrl: CONNECT_FIXTURE_LOGOS.peer,
    },
  ],
  memberCount: 7,
  members: [MARA_WIRE, DEV_WIRE, LENA_WIRE],
  recentAuthors: [AARON_WIRE, SAM_WIRE, MARA_WIRE],
  status: "active",
  endedAt: null,
  conversationCount: 24,
  decisionCount: 5,
});

export const DECISION_WIRE = {
  id: "decision_rollout",
  title: "Roll the importer out to ten percent on Thursday",
  summary: "Ten percent on Thursday, the rest after a week without incidents.",
  resolvedAt: "2026-09-24T10:00:00.000Z",
  url: "https://app.reintersect.com/decisions/decision_rollout",
};

export const conversationWire = () => ({
  id: CONNECT_FIXTURE_IDS.postId,
  title: "Importer rollout: what's left before Thursday?",
  author: MARA_WIRE,
  createdAt: "2026-09-22T09:00:00.000Z",
  lastActivityAt: "2026-09-24T10:00:00.000Z",
  replyCount: 8,
  decision: DECISION_WIRE,
  reactions: [{ emoji: "🚀", count: 3, names: ["Sam Reyes", "Dev Patel", "Aaron Boodman"] }],
  editedAt: null,
  content: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Thanks " },
          { type: "mention", attrs: { itemType: "person", id: "actor_aaron", text: "Aaron" } },
          {
            type: "text",
            text: " for the replicator fix. Two blockers left: the billing migration and the pricing page copy. ",
          },
          { type: "emoji", attrs: { name: "rocket" } },
        ],
      },
      {
        type: "blockquote",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Quoted elsewhere" }] }],
      },
    ],
  },
  fileIds: [],
  callIds: [],
  participants: [AARON_WIRE, DEV_WIRE, SAM_WIRE],
  resources: EMPTY_RESOURCES_WIRE,
});

export const conversationPageWire = () => ({
  items: [
    {
      id: "post_rollout",
      title: "Replicator upgrade calendar",
      author: AARON_WIRE,
      createdAt: "2026-09-21T09:00:00.000Z",
      editedAt: null,
      lastActivityAt: "2026-09-25T09:00:00.000Z",
      replyCount: 3,
      decision: null,
      reactions: [],
      preview: paragraphs("Can we move the upgrade to the week after?"),
      participants: [SAM_WIRE, MARA_WIRE],
    },
  ],
  olderCursor: null,
  newerCursor: null,
  anchorId: null,
  resources: EMPTY_RESOURCES_WIRE,
});

const replyRow = (id: string, content: unknown) => ({
  kind: "reply",
  id,
  author: AARON_WIRE,
  content,
  createdAt: "2026-09-23T12:00:00.000Z",
  editedAt: null,
  repliesToId: null,
  reactions: [],
  fileIds: [],
  sortPath: "01J8Z3K4M5N6P7Q8R9S0T1V2W3",
  depth: 0,
  rootReplyId: id,
});

export const replyPageWire = (replyId: string) => ({
  items: [
    replyRow(
      replyId,
      replyId === CONNECT_FIXTURE_IDS.quietReplyId
        ? { type: "doc", content: [{ type: "image", attrs: { id: "file_photo" } }] }
        : paragraphs(
            "The billing migration is done on our side. Pricing copy lands tomorrow morning.",
          ),
    ),
  ],
  previousCursor: null,
  nextCursor: null,
  anchorId: replyId,
  resources: EMPTY_RESOURCES_WIRE,
});

export const callRecapWire = () => {
  const { call, participants, summary } = guestRecapFixture();

  return {
    call: { ...call, workspaceLogo: null, workspaceLogoTransformedAt: null },
    participants,
    viewerParticipantIds: [],
    summary,
  };
};

export const gateWire = () => ({
  hostWorkspaceName: "Acme",
  hostWorkspaceLogoUrl: CONNECT_FIXTURE_LOGOS.host,
  provider: "slack",
  state: "open",
});

const inviteParties = {
  connectionId: CONNECT_FIXTURE_IDS.connectionId,
  hostOrganizationId: "org_acme",
  hostWorkspaceName: "Acme",
  hostWorkspaceLogoUrl: CONNECT_FIXTURE_LOGOS.host,
  invitedBy: {
    id: "actor_mara",
    name: "Mara Quinn",
    avatarUrl: `${CONNECT_FIXTURE_API_ORIGIN}${avatarPath("actor_mara")}`,
  },
};

export const openInviteWire = () => ({
  _tag: "open",
  ...inviteParties,
  circleName: "Rocicorp",
  circleEmoji: "🤝",
  expiresAt: "2026-10-14T09:00:00.000Z",
  paths: ["slack", "reintersect"],
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const linkInvalid = () => json(404, { _tag: "ConnectLinkInvalidError" });

const unavailable = () => new Response(null, { status: 503 });

const callResponse = (callId: string | undefined) =>
  callId === CONNECT_FIXTURE_IDS.callId
    ? json(200, callRecapWire())
    : json(404, { _tag: "NotFoundError", message: "Call not found" });

const gateResponse = (connectionId: string | undefined, key: string | undefined) => {
  if (connectionId !== CONNECT_FIXTURE_IDS.connectionId) return linkInvalid();
  if (key === CONNECT_FIXTURE_IDS.downKey) return unavailable();
  if (key === CONNECT_FIXTURE_IDS.rotatedKey) return json(200, { ...gateWire(), state: "rotated" });

  return json(200, gateWire());
};

const viewResponse = (url: URL) => {
  const [, , , connectionId, key, resource, postId, replies, callId] = url.pathname.split("/");

  if (resource === "gate") return gateResponse(connectionId, key);
  if (connectionId !== CONNECT_FIXTURE_IDS.connectionId || key === CONNECT_FIXTURE_IDS.rotatedKey) {
    return linkInvalid();
  }
  if (key === CONNECT_FIXTURE_IDS.downKey) return unavailable();
  if (resource === "circle") return json(200, circleWire());
  if (postId === undefined) return json(200, conversationPageWire());
  if (postId !== CONNECT_FIXTURE_IDS.postId) {
    return json(404, { _tag: "NotFoundError", message: "Conversation not found" });
  }
  if (replies === undefined) return json(200, conversationWire());
  if (replies === "calls") return callResponse(callId);

  const around = url.searchParams.get("around") ?? "";

  if (around === CONNECT_FIXTURE_IDS.missingReplyId) {
    return json(404, { _tag: "ConnectViewItemNotFoundError", kind: "reply" });
  }

  return json(200, replyPageWire(around));
};

const inviteResponse = (token: string | undefined) => {
  if (token === CONNECT_FIXTURE_INVITES.open) return json(200, openInviteWire());
  if (token === CONNECT_FIXTURE_INVITES.noInviter) {
    return json(200, { ...openInviteWire(), invitedBy: null, paths: ["reintersect"] });
  }
  if (token === CONNECT_FIXTURE_INVITES.consumed) {
    return json(200, { _tag: "closed", ...inviteParties, reason: "consumed" });
  }
  if (token === CONNECT_FIXTURE_INVITES.revoked) {
    return json(200, { _tag: "closed", ...inviteParties, reason: "revoked" });
  }
  if (token === CONNECT_FIXTURE_INVITES.expired) {
    return json(404, { _tag: "ConnectInviteInvalidError", reason: "expired" });
  }
  if (token === CONNECT_FIXTURE_INVITES.down) return unavailable();

  return json(404, { _tag: "ConnectInviteInvalidError", reason: "unknown" });
};

export const fakeConnectBackendFetch = (input: RequestInfo | URL) => {
  const url = new URL(input instanceof Request ? input.url : input);

  if (!url.href.startsWith(CONNECT_FIXTURE_API_ORIGIN)) {
    return Promise.resolve(new Response(null, { status: 404 }));
  }
  if (url.pathname.startsWith("/connect/view/")) return Promise.resolve(viewResponse(url));
  if (url.pathname.startsWith("/connect/invite/")) {
    return Promise.resolve(inviteResponse(url.pathname.split("/").at(-1)));
  }

  return Promise.resolve(new Response(null, { status: 404 }));
};
