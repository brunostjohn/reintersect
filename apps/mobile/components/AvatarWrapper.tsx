import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { cn, Skeleton } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { AvatarImage } from "@/components/AvatarImage";
import { Facehash, facehashInitials } from "@/components/Facehash";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";
import { useMyMemberId } from "@/lib/member";

export interface AvatarWrapperProps {
  memberId?: string;
  className?: string;
  imageWidth?: number;
}

export const AvatarWrapper = ({
  memberId,
  className,
  imageWidth = avatarRung(40),
}: AvatarWrapperProps) => {
  const [person, details] = useQuery(memberId !== undefined && queries.people.person({ memberId }));

  const user = person?.user;
  const name = userDisplayName(user, "");
  const isLoading = details.type === "unknown" && person === undefined;

  if (isLoading) {
    return <Skeleton className={cn("size-10 rounded-full", className)} />;
  }

  return (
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
      fallback={<Facehash id={memberId ?? ""} initials={facehashInitials(name)} />}
      className={cn("size-10", className)}
    />
  );
};

export type UserAvatarProps = Omit<AvatarWrapperProps, "memberId">;

export const UserAvatar = (props: UserAvatarProps) => {
  const myMemberId = useMyMemberId();

  return <AvatarWrapper memberId={myMemberId} {...props} />;
};
