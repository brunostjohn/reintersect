import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { Effect } from "effect";
import * as Clipboard from "expo-clipboard";
import { Check, Copy, Link2, X } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { Presence } from "@/components/native/Presence";
import { captureMobileEvent } from "@/lib/analytics";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { ConnectRPCClient } from "@/lib/effect/rpc";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";
import { useReconnectInvite } from "./useReconnectInvite";

interface CopyInviteOptions {
  readonly connectionId: string;
  readonly copiedUrl: string | null;
}

const copyInvite = Effect.fn("CircleReconnectBanner.copyInvite")(function* ({
  connectionId,
  copiedUrl,
}: CopyInviteOptions) {
  const client = yield* ConnectRPCClient;

  const url = copiedUrl ?? (yield* client.CreateInvite({ connectionId })).url;
  yield* Effect.tryPromise(() => Clipboard.setStringAsync(url));

  return url;
});

interface CopyLabelProps {
  readonly copying: boolean;
  readonly copied: boolean;
}

const CopyLabel = ({ copying, copied }: CopyLabelProps) => {
  if (copying) {
    return (
      <>
        <ActivityIndicator size="small" />
        <Text>{m.connect_import_banner_creating()}</Text>
      </>
    );
  }

  return (
    <>
      <Icon icon={copied ? Check : Copy} size={14} tone="label" />
      <Text>{copied ? m.connect_import_banner_copied() : m.connect_import_banner_copy()}</Text>
    </>
  );
};

interface ReconnectCardProps {
  readonly connectionId: string;
  readonly onDismiss: () => void;
}

const ReconnectCard = ({ connectionId, onDismiss }: ReconnectCardProps) => {
  const [copying, setCopying] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const copy = () => {
    if (copying) return;

    setCopying(true);
    void ReintersectClientRuntime.runPromise(copyInvite({ connectionId, copiedUrl })).then(
      (url) => {
        setCopying(false);
        setCopiedUrl(url);
        haptics.success();
        captureMobileEvent("connect_invite_link_copied", { target_connection_id: connectionId });
      },
      (error: unknown) => {
        setCopying(false);
        captureException(error);
        showToast({ kind: "error", title: m.connect_import_banner_copy_failed() });
      },
    );
  };

  return (
    <View
      testID="connectReconnectBanner"
      className="mx-4 mt-3 gap-3 rounded-xl border border-border/70 bg-background py-3.5 pr-10 pl-4"
      style={{ borderCurve: "continuous" }}
    >
      <View className="flex-row items-start gap-2.5">
        <View className="h-5 justify-center">
          <Icon icon={Link2} size={16} tone="secondary" />
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text accessibilityRole="header" className="font-medium text-[15px] leading-5">
            {m.connect_import_banner_title()}
          </Text>
          <Text className="text-[13px] text-muted-foreground leading-5">
            {m.connect_import_banner_body()}
          </Text>
        </View>
      </View>
      {copiedUrl === null ? (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          disabled={copying}
          onPress={copy}
        >
          <CopyLabel copying={copying} copied={false} />
        </Button>
      ) : (
        <View className="flex-row items-center gap-2 rounded-md border border-border bg-muted/40 py-1 pr-1 pl-3">
          <Text
            testID="connectReconnectUrl"
            numberOfLines={1}
            className="min-w-0 flex-1 text-[13px]"
          >
            {copiedUrl}
          </Text>
          <Button variant="ghost" size="sm" disabled={copying} onPress={copy}>
            <CopyLabel copying={copying} copied />
          </Button>
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={m.connect_import_banner_dismiss()}
        hitSlop={8}
        onPress={() => {
          haptics.select();
          onDismiss();
        }}
        className="absolute top-2.5 right-2.5 size-7 items-center justify-center rounded-full active:bg-muted"
      >
        <Icon icon={X} size={14} tone="secondary" />
      </Pressable>
    </View>
  );
};

export interface CircleReconnectBannerProps {
  readonly teamId: string;
}

export const CircleReconnectBanner = ({ teamId }: CircleReconnectBannerProps) => {
  const invite = useReconnectInvite(teamId);

  return (
    <Presence value={invite.connectionId ?? null}>
      {(connectionId) => <ReconnectCard connectionId={connectionId} onDismiss={invite.dismiss} />}
    </Presence>
  );
};
