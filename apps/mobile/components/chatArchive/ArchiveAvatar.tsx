import type { ArchiveMessage } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { AvatarImage } from "@/components/AvatarImage";
import { Facehash, facehashInitials } from "@/components/Facehash";

export interface ArchiveAvatarProps {
  message: ArchiveMessage;
  name: string;
  className?: string;
}

export const ArchiveAvatar = ({ message, name, className }: ArchiveAvatarProps) => (
  <AvatarImage
    uri={message.author?.avatarUrl || undefined}
    label={m.mobile_avatar_named({ name })}
    fallback={
      <Facehash
        id={message.author?.id ?? message.authorSourceUserId ?? message.id}
        initials={facehashInitials(name)}
      />
    }
    className={cn("size-8", className)}
  />
);

export interface ArchiveGutterProps extends ArchiveAvatarProps {
  grouped: boolean;
}

export const ArchiveGutter = ({ grouped, ...avatar }: ArchiveGutterProps) =>
  grouped ? <View className="w-8" /> : <ArchiveAvatar {...avatar} />;
