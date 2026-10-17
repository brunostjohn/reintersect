import type { ActorIdentitySource } from "@reintersect/effect/clientUtils";
import { actorDisplayName } from "@reintersect/effect/clientUtils";
import { personPath } from "@reintersect/effect/schema";
import { actorImageUrl } from "@reintersect/tiptap-svelte/actorImage";
import { buildAvatarSrcset } from "$lib/attachments/imageSources";
import { toolkitLogoUrl, wrapApollo } from "$lib/utils";

interface AvatarUserRow {
  readonly image?: string | null;
  readonly imageTransformedAt?: number | null;
}

type ActorRow = ActorIdentitySource & {
  readonly member?: { readonly user?: AvatarUserRow | null } | null;
};

export const actorData = (actor: ActorRow) => {
  const user = actor.member?.user;

  return {
    id: actor.id,
    kind: actor.kind,
    name: actorDisplayName(actor, "") || undefined,
    imageUrl: actorImageUrl(actor, {
      imageResolver: wrapApollo,
      toolkitLogoResolver: toolkitLogoUrl,
    }),
    imageSrcset: user
      ? buildAvatarSrcset({ image: user.image, imageTransformedAt: user.imageTransformedAt })
      : undefined,
    href: actor.kind === "member" ? personPath({ personId: actor.id }) : undefined,
  };
};
