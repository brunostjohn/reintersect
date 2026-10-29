import type {
  PublicLinkGateCircle,
  PublicLinkGateTarget,
  PublicLinkKind,
  PublicLinkSource,
} from "@reintersect/effect/publicLinks";
import type { PublicLinkShape } from "@reintersect/effect/types/publicLink";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { canSharePublicly, publicLinkFreshness } from "@reintersect/effect/publicLinks";
import {
  getPublicLinkEmbedHtml,
  getPublicLinkPermalink,
  isPublicLinkTokenShape,
} from "@reintersect/effect/schema/permalinkUrls";
import { mutators, queries } from "@reintersect/zero";
import { Match } from "effect";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { SHARE_URL } from "$lib/constants";
import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
import { storyShareRefusal } from "./storySources";
import { usePublicLinksFlag } from "./usePublicLinksFlag.svelte";

const CIRCLE_ADMIN_ROLES: ReadonlySet<string> = new Set(["owner", "admin"]);

interface WidenRightOptions {
  readonly createdById: string | undefined;
  readonly viewerMemberId: string;
  readonly role: string | undefined;
}

const mayWiden = ({ createdById, viewerMemberId, role }: WidenRightOptions) =>
  createdById === undefined ||
  createdById === viewerMemberId ||
  (role !== undefined && CIRCLE_ADMIN_ROLES.has(role));

interface Rotation {
  readonly placeholder: string;
  readonly previousToken: string;
}

const sourceIdOf = (source: PublicLinkSource) =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ postId }) => postId,
      decision: ({ postId }) => postId,
      agentChat: ({ conversationId }) => conversationId,
      passport: ({ memberId }) => memberId,
      chatMessage: ({ messageId }) => messageId,
      chatConversation: ({ postId }) => postId,
      story: ({ storyId }) => storyId,
    }),
  );

const circleIdOf = (source: PublicLinkSource | undefined) =>
  source === undefined
    ? undefined
    : Match.value(source).pipe(
        Match.discriminatorsExhaustive("kind")({
          post: ({ teamId }) => teamId,
          decision: ({ teamId }) => teamId,
          agentChat: () => undefined,
          passport: () => undefined,
          chatMessage: ({ teamId }) => teamId,
          chatConversation: ({ teamId }) => teamId,
          story: ({ teamId }) => teamId ?? undefined,
        }),
      );

const waitsForChatFlag = (source: PublicLinkSource | undefined, resolved: boolean) =>
  (source?.kind === "chatMessage" || source?.kind === "chatConversation") && !resolved;

interface ChoiceArgsOptions {
  readonly kind: PublicLinkKind;
  readonly include: boolean;
  readonly shape: PublicLinkShape | undefined;
}

const choiceArgs = ({ kind, include, shape }: ChoiceArgsOptions) => {
  if (kind === "passport") return { includeReplies: false, includePeople: include };
  if (kind === "chatConversation") return { includeReplies: false, shape };

  return { includeReplies: kind === "post" && include };
};

interface GateCircleRow {
  readonly external: boolean;
  readonly kind: string;
}

interface GateTargetOptions {
  readonly source: PublicLinkSource;
  readonly circle: GateCircleRow | undefined;
  readonly connected: boolean;
  readonly chatOn: boolean;
  readonly viewerMemberId: string;
}

const gateTarget = ({
  source,
  circle: row,
  connected,
  chatOn,
  viewerMemberId,
}: GateTargetOptions) => {
  const circle = { external: row?.external ?? true, connected } satisfies PublicLinkGateCircle;
  const chatSurface = chatOn && row?.kind === "chat";

  return Match.value(source).pipe(
    Match.withReturnType<PublicLinkGateTarget>(),
    Match.discriminatorsExhaustive("kind")({
      post: ({ unsupported }) => ({ kind: "post", circle, unsupported }),
      decision: ({ unsupported }) => ({ kind: "decision", circle, unsupported }),
      agentChat: ({ ownerMemberId }) => ({ kind: "agentChat", ownerMemberId, viewerMemberId }),
      passport: ({ memberId }) => ({
        kind: "passport",
        ownerMemberId: memberId,
        viewerMemberId,
      }),
      chatMessage: ({ unsupported }) => ({
        kind: "chatMessage",
        circle,
        unsupported,
        chatSurface,
      }),
      chatConversation: ({ unsupported }) => ({
        kind: "chatConversation",
        circle,
        unsupported,
        chatSurface,
      }),
      story: ({ teamId, audience, ownerMemberId, closed }) => ({
        kind: "story",
        audience,
        circle: teamId === null ? null : circle,
        ownerMemberId,
        viewerMemberId,
        closed,
      }),
    }),
  );
};

export const usePublicLink = (source: () => PublicLinkSource | undefined) => {
  const auth = useAuthContext();
  const flag = usePublicLinksFlag();
  const chatFlag = useCircleChatFlag();
  const connection = useCircleConnection(() => circleIdOf(source()));

  const orgQuery = useZeroQuery(() => queries.orgs.current());
  const circleQuery = useZeroQuery(() => {
    const circleId = circleIdOf(source());

    return circleId === undefined ? undefined : queries.circles.byId({ circleId });
  });
  const sourceLinkQuery = useZeroQuery(() => {
    const current = source();

    return current === undefined || current.kind === "agentChat"
      ? undefined
      : queries.publicLinks.forSource({ kind: current.kind, sourceId: sourceIdOf(current) });
  });
  const chatLinkQuery = useZeroQuery(() => {
    const current = source();

    return current?.kind === "agentChat"
      ? queries.publicLinks.forChat({ conversationId: current.conversationId })
      : undefined;
  });
  const circleRoleQuery = useZeroQuery(() => {
    const current = source();

    return current?.kind === "chatConversation"
      ? queries.publicLinks.circleRole({ teamId: current.teamId })
      : undefined;
  });

  const createLink = useZeroMutation(() => ({
    mutator: mutators.publicLinks.create,
    settlement: "authoritative",
    errorMessage: m.public_links_create_failed(),
  }));
  const rotateLink = useZeroMutation(() => ({
    mutator: mutators.publicLinks.rotate,
    settlement: "authoritative",
    errorMessage: m.public_links_update_failed(),
  }));
  const stopLink = useZeroMutation(() => ({
    mutator: mutators.publicLinks.stop,
    errorMessage: m.public_links_stop_failed(),
  }));

  let rotation = $state<Rotation | null>(null);

  const chatSource = $derived(source()?.kind === "agentChat");
  const linkComplete = $derived(chatSource ? chatLinkQuery.complete : sourceLinkQuery.complete);
  const linkError = $derived(chatSource ? chatLinkQuery.error : sourceLinkQuery.error);
  const link = $derived(chatSource ? chatLinkQuery.current?.publicLink : sourceLinkQuery.current);
  const visible = $derived(flag.flagValue);
  const workspaceEnabled = $derived(orgQuery.current?.publicLinksEnabled === true);
  const circleReady = $derived(
    circleIdOf(source()) === undefined || (circleQuery.complete && connection.complete),
  );
  const chatReady = $derived(!waitsForChatFlag(source(), chatFlag.resolved));
  const gateReady = $derived(
    source() !== undefined && flag.flagResolved && orgQuery.complete && circleReady && chatReady,
  );
  const ready = $derived(gateReady && (linkComplete || link !== undefined));
  const loadFailed = $derived(
    linkError !== undefined || orgQuery.error !== undefined || circleQuery.error !== undefined,
  );

  const gate = $derived.by(() => {
    const current = source();

    if (!gateReady || current === undefined) return { shareable: false, refusal: null };

    const target = gateTarget({
      source: current,
      circle: circleQuery.current,
      connected: connection.identity !== undefined,
      chatOn: chatFlag.flagValue === true,
      viewerMemberId: auth.memberId,
    });

    return {
      shareable: canSharePublicly({ flagOn: visible, workspaceEnabled, target }),
      refusal: storyShareRefusal(target),
    };
  });

  const placeholder = $derived(link !== undefined && !isPublicLinkTokenShape(link.token));
  const rotatingFrom = $derived(
    rotation !== null && link?.token === rotation.placeholder ? rotation.previousToken : null,
  );
  const pending = $derived.by(() => {
    if (rotateLink.isPending || rotatingFrom !== null) return "update";
    if (createLink.isPending || placeholder) return "create";

    return null;
  });
  const shown = $derived.by(() => {
    if (link === undefined) return null;

    const token = placeholder ? rotatingFrom : link.token;

    return token === null ? null : { origin: SHARE_URL, kind: link.kind, token, title: link.title };
  });
  const url = $derived(shown && getPublicLinkPermalink(shown));
  const embedCode = $derived(
    shown &&
      getPublicLinkEmbedHtml({
        ...shown,
        frameTitle: m.public_links_embed_frame_title({ title: shown.title }),
      }),
  );

  const canWiden = $derived(
    mayWiden({
      createdById: link?.createdById,
      viewerMemberId: auth.memberId,
      role: circleRoleQuery.current?.role,
    }),
  );
  const sharerName = $derived(
    link === undefined || link.createdById === auth.memberId
      ? null
      : userDisplayName(link.createdBy?.user),
  );
  const freshness = $derived.by(() => {
    const current = source();

    return link === undefined || current === undefined
      ? null
      : publicLinkFreshness({ link, source: current });
  });

  const create = (include: boolean, shape?: PublicLinkShape) => {
    const current = source();

    if (current === undefined) return;

    void createLink.mutate({
      id: createId(),
      kind: current.kind,
      sourceId: sourceIdOf(current),
      ...choiceArgs({ kind: current.kind, include, shape }),
      token: createId(),
    });
  };

  const update = (include: boolean, shape?: PublicLinkShape) => {
    if (link === undefined || shown === null) return;

    const token = createId();

    rotation = { placeholder: token, previousToken: shown.token };
    void rotateLink.mutate({
      id: link.id,
      ...choiceArgs({ kind: link.kind, include, shape }),
      token,
    });
  };

  const stop = () => {
    if (link !== undefined) void stopLink.mutate({ id: link.id });
  };

  const retry = () => {
    if (sourceLinkQuery.error !== undefined) sourceLinkQuery.refetch();
    if (chatLinkQuery.error !== undefined) chatLinkQuery.refetch();
    if (orgQuery.error !== undefined) orgQuery.refetch();
    if (circleQuery.error !== undefined) circleQuery.refetch();
  };

  return {
    get ready() {
      return ready;
    },
    get gateReady() {
      return gateReady;
    },
    get flagResolved() {
      return flag.flagResolved;
    },
    get visible() {
      return visible;
    },
    get shareable() {
      return gate.shareable;
    },
    get refusal() {
      return gate.refusal;
    },
    get workspaceEnabled() {
      return workspaceEnabled;
    },
    get link() {
      return link;
    },
    get url() {
      return url;
    },
    get embedCode() {
      return embedCode;
    },
    get sharerName() {
      return sharerName;
    },
    get canWiden() {
      return canWiden;
    },
    get pending() {
      return pending;
    },
    get freshness() {
      return freshness;
    },
    get loadFailed() {
      return loadFailed;
    },
    create,
    update,
    stop,
    retry,
  };
};
