/** @jsxImportSource react */
import type {
  ActorIdentity,
  AppAvatar,
  MemberIdentity,
} from "@/components/chat/model/actorIdentityTypes";
import { m } from "@reintersect/copy/messages";
import { Blocks } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { AvatarImage } from "@/components/AvatarImage";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { toolkitLogoUrl } from "@/components/brand/ToolkitLogo";
import { actorAvatarUrl } from "@/components/chat/model/actorIdentity";
import { ExternalPersonAvatar } from "@/components/connect/ExternalPersonAvatar";
import { Facehash, facehashInitials } from "@/components/Facehash";
import { Logo } from "@/components/icons";
import { Icon } from "@/components/native/Icon";
import { PresenceAvatarFrame } from "@/components/presence/PresenceAvatarFrame";
import { useResolvedScheme } from "@/hooks/useTheme";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";
import { byScheme } from "./rowStyles";

const LOGO_ASPECT = 123 / 133;
const LOGO_SCALE = 0.62;
const GLYPH_SCALE = 0.5;
const FRAMED_SURFACE = "bg-card border border-black/10 dark:border-white/15";

const SCHEMED = byScheme((theme) =>
  StyleSheet.create({
    disc: {
      alignItems: "center",
      backgroundColor: theme.muted,
      borderRadius: 9999,
      height: "100%",
      justifyContent: "center",
      width: "100%",
    },
  }),
);

const styles = StyleSheet.create({
  fill: { height: "100%", width: "100%" },
  frame: { flexShrink: 0 },
});

interface FaceProps {
  size: number;
}

interface NamedFacehashProps extends FaceProps {
  id: string;
  name: string | undefined;
}

interface MemberFaceProps extends FaceProps {
  identity: MemberIdentity;
}

interface AgentFaceProps extends FaceProps {
  name: string;
}

interface AppFaceProps extends FaceProps {
  avatar: AppAvatar;
  name: string;
}

interface IdentityFaceProps extends FaceProps {
  identity: ActorIdentity;
}

const avatarLabel = (name: string | undefined) =>
  name ? m.mobile_avatar_named({ name }) : m.mobile_components_avatarwrapper_member_avatar();

const NamedFacehash = ({ id, name, size }: NamedFacehashProps) => (
  <AvatarImage
    uri={undefined}
    label={avatarLabel(name)}
    fallback={<Facehash id={id} initials={facehashInitials(name ?? "")} size={size} />}
    style={styles.fill}
  />
);

const MemberFace = ({ identity, size }: MemberFaceProps) => {
  if (identity.user === null) {
    return <AvatarWrapper memberId={identity.avatarId} className="size-full" />;
  }

  return (
    <AvatarImage
      uri={entityImageUri({
        image: identity.user.image,
        imageTransformedAt: identity.user.imageTransformedAt,
        context: "avatar",
        width: avatarRung(size),
      })}
      label={avatarLabel(identity.name)}
      fallback={
        <Facehash
          id={identity.avatarId}
          initials={facehashInitials(identity.name ?? "")}
          size={size}
        />
      }
      style={styles.fill}
    />
  );
};

const AgentFace = ({ size, name }: AgentFaceProps) => {
  const markHeight = Math.round(size * LOGO_SCALE);
  const schemed = SCHEMED[useResolvedScheme()];

  return (
    <View accessibilityLabel={name} style={schemed.disc}>
      <Logo height={markHeight} width={Math.round(markHeight * LOGO_ASPECT)} />
    </View>
  );
};

const AppFace = ({ avatar, size, name }: AppFaceProps) => {
  const schemed = SCHEMED[useResolvedScheme()];
  const glyph = (
    <View style={schemed.disc}>
      <Icon icon={Blocks} size={Math.round(size * GLYPH_SCALE)} tone="secondary" />
    </View>
  );

  if (avatar.kind === "glyph") return glyph;

  return (
    <AvatarImage
      uri={
        avatar.kind === "image" && avatar.imageTransformedAt != null
          ? entityImageUri({
              image: avatar.url,
              imageTransformedAt: avatar.imageTransformedAt,
              context: "avatar",
              width: avatarRung(size),
            })
          : actorAvatarUrl(avatar, toolkitLogoUrl)
      }
      label={avatarLabel(name)}
      fallback={glyph}
      className={`size-full ${FRAMED_SURFACE}`}
    />
  );
};

const IdentityFace = ({ identity, size }: IdentityFaceProps) => {
  if (identity.kind === "member") return <MemberFace identity={identity} size={size} />;
  if (identity.kind === "agent") return <AgentFace size={size} name={identity.name} />;
  if (identity.kind === "external") {
    return (
      <ExternalPersonAvatar
        id={identity.avatarId}
        name={identity.name}
        imageUrl={identity.avatar.kind === "image" ? identity.avatar.url : null}
        size={size}
      />
    );
  }
  if (identity.kind === "imported" && identity.avatar.kind !== "image") {
    return <NamedFacehash id={identity.avatarId} name={identity.name} size={size} />;
  }

  return <AppFace avatar={identity.avatar} size={size} name={identity.name ?? ""} />;
};

export interface ChatActorAvatarProps {
  identity: ActorIdentity;
  size: number;
  presence?: boolean;
}

export const ChatActorAvatar = ({ identity, size, presence = false }: ChatActorAvatarProps) => {
  if (presence && identity.kind === "member") {
    return (
      <PresenceAvatarFrame memberId={identity.avatarId} size={size}>
        <IdentityFace identity={identity} size={size} />
      </PresenceAvatarFrame>
    );
  }

  return (
    <View style={[styles.frame, { height: size, width: size }]}>
      <IdentityFace identity={identity} size={size} />
    </View>
  );
};
