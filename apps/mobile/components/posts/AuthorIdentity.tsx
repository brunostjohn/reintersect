import type { ActorIdentity, ActorIdentitySource } from "@reintersect/effect/clientUtils";
import type { AppStream } from "@/components/circles/types";
import { m } from "@reintersect/copy/messages";
import {
  ActorAvatar,
  actorIdentity,
  hasActorIdentitySource,
} from "@reintersect/effect/clientUtils";
import { cn, RemoteImage, Text } from "@reintersect/ui-react-native";
import { Option, pipe } from "effect";
import { Blocks } from "lucide-react-native";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { toolkitLogoUrl } from "@/components/brand/ToolkitLogo";
import { ExternalAuthorChip } from "@/components/connect/ExternalAuthorChip";
import { ExternalPersonAvatar } from "@/components/connect/ExternalPersonAvatar";
import { externalAuthor } from "@/components/connect/externalAuthor";
import { Facehash, facehashInitials } from "@/components/Facehash";
import { Logo } from "@/components/icons";
import { Icon } from "@/components/native/Icon";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";

type ActorMemberSource = NonNullable<ActorIdentitySource["member"]>;

export interface AuthorRow extends ActorIdentitySource {
  readonly member?: (ActorMemberSource & { readonly subtitle?: string | null }) | null;
  readonly appStream?:
    | (NonNullable<ActorIdentitySource["appStream"]> &
        Partial<Pick<AppStream, "avatarTransformedAt">>)
    | null;
}

export type AuthorSource = AuthorRow | null | undefined;

export type AuthorAvatarSize = "sm" | "md" | "feed" | "lg";

const AVATAR_SIZES = {
  feed: { className: "size-9", points: 36 },
  lg: { className: "size-10", points: 40 },
  md: { className: "size-8", points: 32 },
  sm: { className: "size-6", points: 24 },
};

const LOGO_ASPECT = 123 / 133;

export const authorIdentity = (author: AuthorSource) =>
  pipe(
    Option.fromNullable(author),
    Option.filter(hasActorIdentitySource),
    Option.map(actorIdentity),
  );

export const authorName = (author: AuthorSource) =>
  Option.match(authorIdentity(author), {
    onNone: () => "",
    onSome: (identity) => identity.name,
  });

export const authorSubtitle = (author: AuthorSource) =>
  pipe(
    authorIdentity(author),
    Option.flatMap((identity) =>
      identity.kind === "member"
        ? Option.fromNullable(author?.member?.subtitle)
        : Option.map(identity.appStream, (stream) => stream.name),
    ),
    Option.map((subtitle) => subtitle.trim()),
    Option.filter((subtitle) => subtitle.length > 0 && subtitle !== authorName(author)),
    Option.getOrUndefined,
  );

interface AvatarUriOptions {
  avatar: ActorAvatar;
  width: number;
  avatarTransformedAt: AppStream["avatarTransformedAt"] | undefined;
}

const avatarUri = ({ avatar, width, avatarTransformedAt }: AvatarUriOptions) =>
  ActorAvatar.$match(avatar, {
    StorageKey: ({ key }) =>
      entityImageUri({
        image: key,
        imageTransformedAt: avatarTransformedAt,
        context: "avatar",
        width,
      }),
    Toolkit: ({ slug }) => toolkitLogoUrl(slug),
    Url: ({ url }) => url,
  });

interface IdentityAvatarProps {
  identity: ActorIdentity;
  size: AuthorAvatarSize;
  avatarTransformedAt: AppStream["avatarTransformedAt"] | undefined;
}

const IdentityAvatar = ({ identity, size, avatarTransformedAt }: IdentityAvatarProps) => {
  const { className, points } = AVATAR_SIZES[size];
  const uri = Option.getOrUndefined(
    Option.map(identity.avatar, (avatar) =>
      avatarUri({ avatar, width: avatarRung(points), avatarTransformedAt }),
    ),
  );

  if (identity.kind === "member") {
    return (
      <AvatarWrapper memberId={Option.getOrUndefined(identity.memberId)} className={className} />
    );
  }

  if (identity.kind === "agent") {
    const markHeight = Math.round(points * 0.62);
    return (
      <View
        accessibilityLabel={identity.name}
        className={cn(className, "items-center justify-center rounded-full bg-muted")}
      >
        <Logo height={markHeight} width={Math.round(markHeight * LOGO_ASPECT)} />
      </View>
    );
  }

  if (identity.kind === "external") {
    return (
      <ExternalPersonAvatar id={identity.id} name={identity.name} imageUrl={uri} size={points} />
    );
  }

  if (uri !== undefined) {
    return (
      <RemoteImage
        accessibilityLabel={identity.name}
        source={{ uri }}
        recyclingKey={uri}
        contentFit="cover"
        style={{ borderRadius: points / 2, height: points, width: points }}
      />
    );
  }

  if (identity.kind === "imported") {
    return (
      <View className={cn(className, "overflow-hidden rounded-full")}>
        <Facehash id={identity.id} initials={facehashInitials(identity.name)} size={points} />
      </View>
    );
  }

  return (
    <View className={cn(className, "items-center justify-center rounded-full bg-muted")}>
      <Icon icon={Blocks} size={Math.round(points * 0.45)} tone="secondary" />
    </View>
  );
};

export interface AuthorAvatarProps {
  author: AuthorSource;
  size: AuthorAvatarSize;
}

export const AuthorAvatar = ({ author, size }: AuthorAvatarProps) =>
  Option.match(authorIdentity(author), {
    onNone: () => <View className={cn(AVATAR_SIZES[size].className, "rounded-full bg-muted")} />,
    onSome: (identity) => (
      <IdentityAvatar
        identity={identity}
        size={size}
        avatarTransformedAt={
          identity.kind === "app" &&
          Option.exists(
            identity.avatar,
            (avatar) =>
              avatar._tag === "StorageKey" && avatar.key === author?.appStream?.avatarKey?.trim(),
          )
            ? author?.appStream?.avatarTransformedAt
            : undefined
        }
      />
    ),
  });

export interface AuthorChipProps {
  author: AuthorSource;
}

const authorKind = (author: AuthorSource) =>
  Option.getOrUndefined(Option.map(authorIdentity(author), (identity) => identity.kind));

const externalWorkspace = (author: AuthorSource) =>
  Option.getOrUndefined(Option.filter(externalAuthor(author), (row) => row.workspaceName !== null));

export const hasAuthorChip = (author: AuthorSource) => {
  const kind = authorKind(author);
  return kind === "app" || kind === "agent";
};

export const hasAuthorQualifier = (author: AuthorSource) =>
  hasAuthorChip(author) || externalWorkspace(author) !== undefined;

export const AuthorChip = ({ author }: AuthorChipProps) => {
  const agentNoun = useAgentNoun();
  const kind = authorKind(author);
  const external = externalWorkspace(author);

  if (external?.workspaceName) {
    return (
      <ExternalAuthorChip workspaceName={external.workspaceName} peerKind={external.peerKind} />
    );
  }

  if (kind !== "app" && kind !== "agent") return null;

  return (
    <View className="h-4 justify-center rounded-full border border-border px-1.5">
      <Text className="font-medium text-[11px] text-muted-foreground leading-[13px]">
        {kind === "app" ? m.circles_apps_app_chip() : agentNoun.title}
      </Text>
    </View>
  );
};
