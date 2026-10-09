import type {
  PublicLinkGateTarget,
  PublicLinkKind,
  PublicLinkSource,
} from "@reintersect/effect/publicLinks";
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
import { usePublicLinksFlag } from "./usePublicLinksFlag.svelte";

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
        }),
      );

const includeArgs = (kind: PublicLinkKind, include: boolean) =>
  kind === "passport"
    ? { includeReplies: false, includePeople: include }
    : { includeReplies: kind === "post" && include };

export const usePublicLink = (source: () => PublicLinkSource | undefined) => {
  const auth = useAuthContext();
  const flag = usePublicLinksFlag();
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
  const gateReady = $derived(
    source() !== undefined && flag.flagResolved && orgQuery.complete && circleReady,
  );
  const ready = $derived(gateReady && (linkComplete || link !== undefined));
  const loadFailed = $derived(
    linkError !== undefined || orgQuery.error !== undefined || circleQuery.error !== undefined,
  );

  const shareable = $derived.by(() => {
    const current = source();

    if (!gateReady || current === undefined) return false;

    const circle = {
      external: circleQuery.current?.external ?? true,
      connected: connection.identity !== undefined,
    };
    const target = Match.value(current).pipe(
      Match.withReturnType<PublicLinkGateTarget>(),
      Match.discriminatorsExhaustive("kind")({
        post: ({ unsupported }) => ({ kind: "post", circle, unsupported }),
        decision: ({ unsupported }) => ({ kind: "decision", circle, unsupported }),
        agentChat: ({ ownerMemberId }) => ({
          kind: "agentChat",
          ownerMemberId,
          viewerMemberId: auth.memberId,
        }),
        passport: ({ memberId }) => ({
          kind: "passport",
          ownerMemberId: memberId,
          viewerMemberId: auth.memberId,
        }),
      }),
    );

    return canSharePublicly({ flagOn: visible, workspaceEnabled, target });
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

  const create = (include: boolean) => {
    const current = source();

    if (current === undefined) return;

    void createLink.mutate({
      id: createId(),
      kind: current.kind,
      sourceId: sourceIdOf(current),
      ...includeArgs(current.kind, include),
      token: createId(),
    });
  };

  const update = (include: boolean) => {
    if (link === undefined || shown === null) return;

    const token = createId();

    rotation = { placeholder: token, previousToken: shown.token };
    void rotateLink.mutate({ id: link.id, ...includeArgs(link.kind, include), token });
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
    get visible() {
      return visible;
    },
    get shareable() {
      return shareable;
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
