import type { NotificationPerson } from "@/components/notifications/notificationVisual";
import { m } from "@reintersect/copy/messages";
import { cn, RemoteImage, Text } from "@reintersect/ui-react-native";
import { Blocks, MessageCircleReply } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { ExternalPersonAvatar } from "@/components/connect/ExternalPersonAvatar";
import { Facehash } from "@/components/Facehash";
import { Logo } from "@/components/icons";
import { Icon } from "@/components/native/Icon";

const COLLAGE_FACES = 3;
const CELL_MARK_HEIGHT = 11;
const CELL_SIZE = 20;
const LOGO_ASPECT = 123 / 133;

const styles = StyleSheet.create({
  cell: { height: CELL_SIZE, width: CELL_SIZE },
});

const CollageCell = ({ author }: { author: NotificationPerson }) => {
  if (author.kind === "agent") {
    return (
      <View className="size-5 items-center justify-center bg-muted">
        <Logo height={CELL_MARK_HEIGHT} width={Math.round(CELL_MARK_HEIGHT * LOGO_ASPECT)} />
      </View>
    );
  }

  if (author.avatar !== undefined) {
    return (
      <RemoteImage
        contentFit="cover"
        source={{ uri: author.avatar }}
        recyclingKey={author.avatar}
        style={styles.cell}
      />
    );
  }

  if (author.kind === "external") {
    return <ExternalPersonAvatar id={author.id} name={author.name} size={CELL_SIZE} square />;
  }

  if (author.kind === "app") {
    return (
      <View className="size-5 items-center justify-center bg-muted">
        <Icon icon={Blocks} size={10} tone="secondary" />
      </View>
    );
  }

  return (
    <View className="size-5">
      <Facehash id={author.id} initials={author.initials} />
    </View>
  );
};

export interface ReplyCollageProps {
  authors: NotificationPerson[];
}

export const ReplyCollage = ({ authors }: ReplyCollageProps) => {
  const overflow = authors.length - COLLAGE_FACES;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={m.notifications_reply_authors_label({ count: authors.length })}
      className="size-10 flex-row flex-wrap overflow-hidden rounded-full bg-muted"
    >
      {authors.slice(0, COLLAGE_FACES).map((author) => (
        <CollageCell key={author.id} author={author} />
      ))}
      <View
        className={cn(
          "items-center justify-center",
          authors.length === 2 ? "h-5 w-full" : "size-5",
        )}
      >
        {overflow > 0 ? (
          <Text
            maxFontSizeMultiplier={1.2}
            numberOfLines={1}
            className="font-semibold text-caption2 text-foreground tabular-nums"
          >
            +{overflow}
          </Text>
        ) : (
          <Icon icon={MessageCircleReply} size={12} tone="label" />
        )}
      </View>
    </View>
  );
};
