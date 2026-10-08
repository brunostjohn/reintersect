import type { ArchiveMessage } from "./types";
import { m } from "@reintersect/copy/messages";
import { Avatar, cn } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { Facehash, facehashInitials } from "@/components/Facehash";

export interface ArchiveAvatarProps {
  message: ArchiveMessage;
  name: string;
  className?: string;
}

export const ArchiveAvatar = ({ message, name, className }: ArchiveAvatarProps) => (
  <Avatar.Root alt={m.mobile_avatar_named({ name })} className={cn("size-8", className)}>
    {message.author?.avatarUrl ? <Avatar.Image source={{ uri: message.author.avatarUrl }} /> : null}
    <Avatar.Fallback className="bg-transparent">
      <Facehash
        id={message.author?.id ?? message.authorSourceUserId ?? message.id}
        initials={facehashInitials(name)}
      />
    </Avatar.Fallback>
  </Avatar.Root>
);

export interface ArchiveGutterProps extends ArchiveAvatarProps {
  grouped: boolean;
}

export const ArchiveGutter = ({ grouped, ...avatar }: ArchiveGutterProps) =>
  grouped ? <View className="w-8" /> : <ArchiveAvatar {...avatar} />;
