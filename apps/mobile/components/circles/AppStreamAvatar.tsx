import type { AppStream } from "@/components/circles/types";
import { ActorAvatar, appStreamAvatar } from "@reintersect/effect/clientUtils";
import { RemoteImage } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { Blocks } from "lucide-react-native";
import { View } from "react-native";
import { ToolkitLogo } from "@/components/brand/ToolkitLogo";
import { Icon } from "@/components/native/Icon";
import { wrapApollo } from "@/lib/apolloCdn";

const imageUri = (avatar: ActorAvatar) =>
  ActorAvatar.$match(avatar, {
    StorageKey: ({ key }) => wrapApollo(key),
    Toolkit: () => undefined,
    Url: ({ url }) => url,
  });

export interface AppStreamAvatarProps {
  stream: Pick<AppStream, "avatarKey" | "avatarUrl" | "avatarToolkitSlug">;
  size: number;
}

export const AppStreamAvatar = ({ stream, size }: AppStreamAvatarProps) => {
  const avatar = Option.getOrUndefined(appStreamAvatar(stream));
  const frame = { borderRadius: size / 2, height: size, width: size };
  const uri = avatar === undefined ? undefined : imageUri(avatar);

  if (avatar?._tag === "Toolkit") return <ToolkitLogo slug={avatar.slug} size={size} />;
  if (uri !== undefined) {
    return <RemoteImage source={{ uri }} recyclingKey={uri} contentFit="cover" style={frame} />;
  }

  return (
    <View className="items-center justify-center bg-muted" style={frame}>
      <Icon icon={Blocks} size={Math.round(size / 2)} tone="secondary" />
    </View>
  );
};
