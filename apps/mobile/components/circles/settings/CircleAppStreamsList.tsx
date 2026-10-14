import type { AppStream } from "@/components/circles/types";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import { Plus } from "lucide-react-native";
import { Alert, Pressable, View } from "react-native";
import { CircleAppStreamRow } from "@/components/circles/settings/CircleAppStreamRow";
import { ListError } from "@/components/ListError";
import { Icon } from "@/components/native/Icon";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedSeparator } from "@/components/settings/GroupedRows";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

interface CircleAppStreamsListProps {
  slug: string;
  teamId: string;
  pending: boolean;
  onAdd: () => void;
  onEdit: (stream: AppStream) => void;
  onCopyUrl: (url: string) => Promise<void>;
  onRevealUrl: (url: string, name: string) => void;
  onRetry: () => void;
}

const getStreamUrl = Effect.fnUntraced(function* (options: { slug: string; id: string }) {
  const client = yield* APIClient;
  return yield* client.AppStreams.getAppStreamUrl({ path: options });
});

const rotateStreamUrl = Effect.fnUntraced(function* (options: { slug: string; id: string }) {
  const client = yield* APIClient;
  return yield* client.AppStreams.rotateAppStreamSecret({ path: options });
});

export const CircleAppStreamsList = ({
  slug,
  teamId,
  pending,
  onAdd,
  onEdit,
  onCopyUrl,
  onRevealUrl,
  onRetry,
}: CircleAppStreamsListProps) => {
  const z = useZero();
  const [streams, details] = useQuery(queries.appStreams.forCircle({ teamId }));
  const getUrlMutation = useMutation(
    eq.mutationOptions({
      mutationFn: (id: string) => getStreamUrl({ slug, id }),
      mutationKey: ["getCircleAppStreamUrl", slug],
    }),
  );
  const rotateMutation = useMutation(
    eq.mutationOptions({
      mutationFn: (id: string) => rotateStreamUrl({ slug, id }),
      mutationKey: ["rotateCircleAppStreamUrl", slug],
    }),
  );

  const copyCurrentUrl = async (id: string, streamName: string) => {
    try {
      const result = await getUrlMutation.mutateAsync(id);
      onRevealUrl(result.url, streamName);
      await onCopyUrl(result.url);
    } catch {
      showToast({ kind: "error", title: m.settings_circle_apps_copy_url_failed() });
    }
  };

  const regenerate = (id: string, streamName: string) => {
    Alert.alert(
      m.settings_circle_apps_regenerate_title(),
      m.settings_circle_apps_regenerate_description(),
      [
        { text: m.settings_circle_apps_regenerate_keep(), style: "cancel" },
        {
          text: m.settings_circle_apps_regenerate_url(),
          onPress: () => {
            void rotateMutation.mutateAsync(id).then(
              (result) => onRevealUrl(result.url, streamName),
              () => showToast({ kind: "error", title: m.settings_circle_apps_regenerate_failed() }),
            );
          },
        },
      ],
    );
  };

  const revoke = (id: string, streamName: string) => {
    Alert.alert(
      m.settings_circle_apps_revoke_title({ name: streamName }),
      m.settings_circle_apps_revoke_description(),
      [
        { text: m.settings_circle_apps_revoke_keep(), style: "cancel" },
        {
          text: m.settings_circle_apps_revoke_confirm(),
          style: "destructive",
          onPress: () => runMutation(z.mutate(mutators.appStream.revoke({ id }))),
        },
      ],
    );
  };

  const menuItems = (stream: AppStream): NativeDropdownItem[] => {
    const editItem: NativeDropdownItem = {
      disabled: pending,
      label: m.common_actions_edit(),
      onPress: () => onEdit(stream),
      icon: "pencil",
    };
    if (stream.revokedAt !== null) return [editItem];
    return [
      {
        disabled: getUrlMutation.isPending,
        label: m.settings_circle_apps_copy_url(),
        onPress: () => {
          void copyCurrentUrl(stream.id, stream.name);
        },
        icon: "copy",
      },
      editItem,
      {
        disabled: rotateMutation.isPending,
        label: m.settings_circle_apps_regenerate_url(),
        onPress: () => regenerate(stream.id, stream.name),
        icon: "rotate-ccw",
      },
      {
        destructive: true,
        label: m.settings_circle_apps_revoke(),
        onPress: () => revoke(stream.id, stream.name),
        icon: "ban",
      },
    ];
  };

  return (
    <>
      {details.type === "error" ? (
        <ListError
          message={m.settings_circle_webhooks_load_failed()}
          action={{ label: m.common_actions_retry(), onPress: onRetry }}
        />
      ) : null}
      {details.type === "error" ? null : (
        <InsetGroup className="mt-6" footer={m.settings_circle_apps_description()}>
          <Pressable
            testID="circleAppAddRow"
            onPress={onAdd}
            disabled={pending}
            accessibilityRole="button"
            className="min-h-14 flex-row items-center gap-3 px-4 py-3 active:bg-muted"
          >
            <View className="size-8 items-center justify-center rounded-full border border-muted-foreground/40 border-dashed">
              <Icon icon={Plus} size={16} tone="label" />
            </View>
            <Text className="font-medium text-foreground text-sm">
              {m.settings_circle_apps_add()}
            </Text>
            {streams.length > 0 ? <GroupedSeparator /> : null}
          </Pressable>
          {streams.map((stream, index) => (
            <CircleAppStreamRow
              key={stream.id}
              stream={stream}
              items={menuItems(stream)}
              separator={index < streams.length - 1}
            />
          ))}
        </InsetGroup>
      )}
    </>
  );
};
