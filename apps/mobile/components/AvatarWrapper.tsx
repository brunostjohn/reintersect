import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { cn, Skeleton } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { AvatarImage } from "@/components/AvatarImage";
import { Facehash, facehashInitials } from "@/components/Facehash";
import { PresenceAvatarFrame } from "@/components/presence/PresenceAvatarFrame";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";
import { useMyMemberId } from "@/lib/member";

export type AvatarUser = NonNullable<Parameters<typeof userDisplayName>[0]> & {
  readonly image?: string | null;
  readonly imageTransformedAt?: number | Date | null;
};

interface AvatarWrapperBaseProps {
  memberId?: string;
  user?: AvatarUser | null;
  className?: string;
  imageWidth?: number;
}

interface PlainAvatarWrapperProps extends AvatarWrapperBaseProps {
  presence?: false;
  size?: never;
}

interface PresenceAvatarWrapperProps extends AvatarWrapperBaseProps {
  presence: true;
  size: number;
}

export type AvatarWrapperProps = PlainAvatarWrapperProps | PresenceAvatarWrapperProps;

export const AvatarWrapper = (props: AvatarWrapperProps) => {
  const { memberId, user: knownUser, className, imageWidth = avatarRung(40) } = props;
  const [person, details] = useQuery(
    knownUser === undefined && memberId !== undefined && queries.people.person({ memberId }),
  );

  const user = knownUser === undefined ? person?.user : knownUser;
  const name = userDisplayName(user, "");
  const isLoading = knownUser === undefined && details.type === "unknown" && person === undefined;
  const faceClassName = props.presence ? "size-full" : className;

  const face = isLoading ? (
    <Skeleton className={cn("size-10 rounded-full", faceClassName)} />
  ) : (
    <AvatarImage
      uri={entityImageUri({
        image: user?.image,
        imageTransformedAt: user?.imageTransformedAt,
        context: "avatar",
        width: imageWidth,
      })}
      label={
        name.length > 0
          ? m.mobile_avatar_named({ name })
          : m.mobile_components_avatarwrapper_member_avatar()
      }
      fallback={
        <Facehash
          id={memberId ?? ""}
          initials={facehashInitials(name)}
          size={props.presence ? props.size : undefined}
        />
      }
      className={cn("size-10", faceClassName)}
    />
  );

  if (!props.presence) return face;

  return (
    <PresenceAvatarFrame memberId={memberId} size={props.size} className={className}>
      {face}
    </PresenceAvatarFrame>
  );
};

export type UserAvatarProps =
  | Omit<PlainAvatarWrapperProps, "memberId">
  | Omit<PresenceAvatarWrapperProps, "memberId">;

export const UserAvatar = (props: UserAvatarProps) => {
  const myMemberId = useMyMemberId();

  return <AvatarWrapper memberId={myMemberId} {...props} />;
};
