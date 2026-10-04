import type { JoinInvite } from "@reintersect/connect-svelte/join";
import type { ConnectOgState } from "$lib/og/connectTypes";
import { JoinInviteState, joinCircleLabel } from "@reintersect/connect-svelte/join";
import { m } from "@reintersect/copy/messages";
import { connectJoinPath } from "@reintersect/effect/schema/permalinkUrls";
import { connectMetaTags, connectTitleMeta } from "$lib/connectMeta";
import {
  connectInviteOgAlt,
  connectInviteOgPath,
  connectInviteOgState,
  connectStateOgAlt,
} from "$lib/connectOg";
import { connectStateCard } from "$lib/og/connectStateCard";

interface JoinPagePlace {
  readonly token: string;
  readonly shareOrigin: string;
}

const joinPagePaths = ({ token, shareOrigin }: JoinPagePlace) =>
  ({
    type: "website",
    shareOrigin,
    pagePath: connectJoinPath(token),
    imagePath: connectInviteOgPath(token),
  }) as const;

const headlineText = (invite: JoinInvite) => {
  const names = { workspace: invite.hostWorkspaceName, circle: joinCircleLabel(invite) };

  return invite.invitedBy
    ? m.connect_join_headline({ ...names, inviter: invite.invitedBy.name })
    : m.connect_join_headline_no_inviter(names);
};

interface JoinStateMetaOptions extends JoinPagePlace {
  readonly state: ConnectOgState;
}

const joinStateMeta = ({ state, ...place }: JoinStateMetaOptions) => {
  const { title, detail } = connectStateCard(state);

  return connectMetaTags({
    ...joinPagePaths(place),
    title,
    pageTitle: m.connect_join_state_page_title({ title }),
    description: detail,
    imageAlt: connectStateOgAlt(state),
  });
};

export const joinTransitMeta = (title: string) =>
  connectTitleMeta(m.connect_join_state_page_title({ title }));

export interface JoinPageMetaOptions extends JoinPagePlace {
  readonly state: JoinInviteState | undefined;
}

export const joinPageMeta = ({ state, ...place }: JoinPageMetaOptions) => {
  if (state === undefined) return connectTitleMeta(m.connect_join_page_title_generic());

  return JoinInviteState.$match(state, {
    Open: ({ invite }) =>
      connectMetaTags({
        ...joinPagePaths(place),
        title: m.connect_join_og_title({ workspace: invite.hostWorkspaceName }),
        pageTitle: m.connect_join_page_title({ workspace: invite.hostWorkspaceName }),
        description: headlineText(invite),
        imageAlt: connectInviteOgAlt(invite),
      }),
    Closed: ({ reason }) => joinStateMeta({ ...place, state: connectInviteOgState(reason) }),
    Unknown: () => joinStateMeta({ ...place, state: connectInviteOgState("unknown") }),
    Unavailable: () => connectTitleMeta(m.connect_join_page_title_generic()),
  });
};
