import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type {
  NotificationPerson,
  NotificationVisual,
} from "@/components/notifications/notificationVisual";
import { m } from "@reintersect/copy/messages";
import { Avatar } from "@reintersect/ui-react-native";
import { Image } from "expo-image";
import { Blocks, UserRound } from "lucide-react-native";
import { View } from "react-native";
import { ExternalPersonAvatar } from "@/components/connect/ExternalPersonAvatar";
import { Facehash } from "@/components/Facehash";
import { Logo } from "@/components/icons";
import { Icon } from "@/components/native/Icon";
import { FALLBACK_ICON, showsAppIcon } from "@/components/notifications/notificationVisual";
import { ReplyCollage } from "@/components/notifications/ReplyCollage";

const AVATAR_SIZE = 40;
const BADGE_SIZE = 20;
const BADGE_OFFSET = -4;
const MARK_HEIGHT = 25;
const LOGO_ASPECT = 123 / 133;

export interface NotificationAvatarProps {
  visual: NotificationVisual;
}

const IconCircle = ({ icon }: { icon: LucideIcon }) => (
  <View className="size-10 items-center justify-center rounded-full bg-muted">
    <Icon icon={icon} size={20} tone="secondary" />
  </View>
);

interface BadgedProps {
  icon: LucideIcon | undefined;
  children: ReactNode;
}

const Badged = ({ icon, children }: BadgedProps) => (
  <View>
    {children}
    {icon === undefined ? null : (
      <View
        className="absolute items-center justify-center rounded-full border-background bg-muted"
        style={{
          borderWidth: 1.5,
          bottom: BADGE_OFFSET,
          height: BADGE_SIZE,
          right: BADGE_OFFSET,
          width: BADGE_SIZE,
        }}
      >
        <Icon icon={icon} size={11} tone="label" />
      </View>
    )}
  </View>
);

const AgentMark = ({ label }: { label: string }) => (
  <View
    accessibilityLabel={label}
    className="size-10 items-center justify-center rounded-full bg-muted"
  >
    <Logo height={MARK_HEIGHT} width={Math.round(MARK_HEIGHT * LOGO_ASPECT)} />
  </View>
);

const RoundImage = ({ uri }: { uri: string }) => (
  <Image
    contentFit="cover"
    source={{ uri }}
    style={{ borderRadius: AVATAR_SIZE / 2, height: AVATAR_SIZE, width: AVATAR_SIZE }}
  />
);

interface PersonAvatarProps {
  person: NotificationPerson;
  imageUrl: string | undefined;
}

const PersonAvatar = ({ person, imageUrl }: PersonAvatarProps) => (
  <Avatar.Root
    alt={
      person.name.length > 0
        ? m.mobile_avatar_named({ name: person.name })
        : m.mobile_notifications_notificationavatar_notification_avatar()
    }
    className="size-10 overflow-hidden rounded-full"
  >
    {imageUrl === undefined ? null : <Avatar.Image source={{ uri: imageUrl }} />}
    <Avatar.Fallback className="bg-transparent">
      <Facehash id={person.id} initials={person.initials} />
    </Avatar.Fallback>
  </Avatar.Root>
);

const ImageAvatar = ({ uri }: { uri: string }) => (
  <Avatar.Root
    alt={m.mobile_notifications_notificationavatar_notification_avatar()}
    className="size-10 overflow-hidden rounded-full"
  >
    <Avatar.Image source={{ uri }} />
    <Avatar.Fallback className="bg-muted">
      <Icon icon={UserRound} size={20} tone="secondary" />
    </Avatar.Fallback>
  </Avatar.Root>
);

interface PrimaryAvatarProps {
  person: NotificationPerson | undefined;
  imageUrl: string | undefined;
}

const PrimaryAvatar = ({ person, imageUrl }: PrimaryAvatarProps) => {
  if (person?.kind === "agent") return <AgentMark label={person.name} />;
  if (person?.kind === "app" && imageUrl === undefined) return <IconCircle icon={Blocks} />;
  if (person?.kind === "app" && imageUrl !== undefined) return <RoundImage uri={imageUrl} />;
  if (person?.kind === "external") {
    return (
      <ExternalPersonAvatar
        id={person.id}
        name={person.name}
        imageUrl={imageUrl}
        size={AVATAR_SIZE}
      />
    );
  }
  if (person !== undefined) return <PersonAvatar person={person} imageUrl={imageUrl} />;
  if (imageUrl !== undefined) return <ImageAvatar uri={imageUrl} />;
  return <IconCircle icon={FALLBACK_ICON} />;
};

export const NotificationAvatar = ({ visual }: NotificationAvatarProps) => {
  if (showsAppIcon(visual)) return <IconCircle icon={Blocks} />;
  if (visual.replyAuthors.length > 1) return <ReplyCollage authors={visual.replyAuthors} />;

  const person = visual.replyAuthors.length === 1 ? visual.replyAuthors[0] : visual.actor;
  const imageUrl = visual.notificationAvatar ?? person?.avatar;

  if (person === undefined && imageUrl === undefined) {
    return <IconCircle icon={visual.workflowIcon ?? FALLBACK_ICON} />;
  }

  return (
    <Badged icon={visual.workflowIcon}>
      <PrimaryAvatar person={person} imageUrl={imageUrl} />
    </Badged>
  );
};
