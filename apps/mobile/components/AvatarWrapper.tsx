import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { Avatar, cn, Skeleton } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Facehash, facehashInitials } from "@/components/Facehash";
import { wrapApollo } from "@/lib/apolloCdn";
import { useMyMemberId } from "@/lib/member";

export interface AvatarWrapperProps {
  memberId?: string;
  className?: string;
  imageClassName?: string;
}

export const AvatarWrapper = ({ memberId, className, imageClassName }: AvatarWrapperProps) => {
  const [person, details] = useQuery(memberId !== undefined && queries.people.person({ memberId }));

  const user = person?.user;
  const name = userDisplayName(user, "");
  const imageUri = wrapApollo(user?.image);
  const isLoading = details.type === "unknown" && person === undefined;

  if (isLoading) {
    return <Skeleton className={cn("size-10 rounded-full", className)} />;
  }

  return (
    <Avatar.Root
      alt={
        name.length > 0
          ? m.mobile_avatar_named({ name })
          : m.mobile_components_avatarwrapper_member_avatar()
      }
      className={cn("size-10 overflow-hidden rounded-full", className)}
    >
      {imageUri !== undefined && (
        <Avatar.Image className={imageClassName} source={{ uri: imageUri }} />
      )}
      <Avatar.Fallback className="bg-transparent">
        <Facehash id={memberId ?? ""} initials={facehashInitials(name)} />
      </Avatar.Fallback>
    </Avatar.Root>
  );
};

export type UserAvatarProps = Omit<AvatarWrapperProps, "memberId">;

export const UserAvatar = (props: UserAvatarProps) => {
  const myMemberId = useMyMemberId();

  return <AvatarWrapper memberId={myMemberId} {...props} />;
};
