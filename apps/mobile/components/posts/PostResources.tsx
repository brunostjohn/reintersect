import type { LinkedPost, Resource } from "@/components/posts/postResourceRows";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useRouter } from "expo-router";
import { Link2 } from "lucide-react-native";
import { useFeatureFlagResult } from "posthog-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { safeAgentLink, useOpenAgentLink } from "@/components/agents/AgentLink";
import { LinkEntry, ResourceEntry } from "@/components/posts/PostResourceEntry";
import { PostSectionHeader } from "@/components/posts/PostSectionHeader";
import { usePost } from "@/components/posts/postContext";
import { ledgerCounts, ledgerEntries, postLinks } from "@/components/posts/postResourceRows";
import { useMe } from "@/hooks/useMe";
import { captureMobileEvent } from "@/lib/analytics";
import { dev } from "@/lib/constants";
import { useMyMemberId } from "@/lib/member";
import { posthog } from "@/lib/posthog";
import { showToast } from "@/lib/toast";

const OPEN_ROW_LIMIT = 3;

const settled = async (result: ReturnType<ReturnType<typeof useZero>["mutate"]>) => {
  const client = await result.client;
  if (client.type === "error") throw new Error(client.error.message);
  const server = await result.server;
  if (server.type === "error") throw new Error(server.error.message);
};

export const PostResources = () => {
  const { post } = usePost();
  const router = useRouter();
  const z = useZero();
  const openLink = useOpenAgentLink();
  const { isAdminOrOwner } = useMe();
  const myMemberId = useMyMemberId();
  const [circles] = useQuery(queries.circles.myCircles());
  const flag = useFeatureFlagResult("memoryExtras", posthog);
  const enabled = dev || (flag?.variant ?? flag?.enabled) === true;
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const [removed, setRemoved] = useState<Resource | null>(null);
  const [pending, setPending] = useState(false);
  const captured = useRef(false);

  const circleRole = circles?.find((row) => row.teamId === post.teamId)?.role;
  const canManage =
    post.authorId === myMemberId ||
    isAdminOrOwner ||
    circleRole === "owner" ||
    circleRole === "admin";
  const resources = post.resources.filter((row) => row.externalRef !== removed?.externalRef);
  const links = postLinks(post);
  const rows = ledgerEntries(resources, links);
  const counts = ledgerCounts(resources, links);
  const open = expanded ?? rows.length <= OPEN_ROW_LIMIT;

  useEffect(() => {
    if (!enabled || rows.length === 0 || captured.current) return;
    captured.current = true;
    captureMobileEvent("post_resources_shown", {
      post_id: post.id,
      linked_count: counts.linked,
      related_count: counts.related,
      mention_count: counts.mentions,
      related_post_count: counts.relatedPosts,
    });
  }, [
    enabled,
    rows.length,
    counts.linked,
    counts.related,
    counts.mentions,
    counts.relatedPosts,
    post.id,
  ]);

  const mutateWith = async (action: () => Promise<void>, failure: string) => {
    if (pending) return;
    setPending(true);
    try {
      await action();
    } catch (error) {
      captureException(error);
      showToast({ kind: "error", title: failure });
    } finally {
      setPending(false);
    }
  };

  const dismissResource = (row: Resource) =>
    mutateWith(async () => {
      await settled(
        z.mutate(
          mutators.post.dismissResource({
            id: createId(),
            postId: post.id,
            provider: row.provider,
            externalRef: row.externalRef,
            ...(row.resource?.url ? { url: row.resource.url } : {}),
            title: row.resource?.title ?? row.nodeTitle ?? row.externalRef,
          }),
        ),
      );
      setRemoved(row);
      showToast({ kind: "success", title: m.circles_resource_removed() });
    }, m.circles_resource_remove_failed());

  const restoreResource = () =>
    mutateWith(async () => {
      if (!removed) return;
      await settled(
        z.mutate(
          mutators.post.restoreResource({
            postId: post.id,
            provider: removed.provider,
            externalRef: removed.externalRef,
          }),
        ),
      );
      setRemoved(null);
    }, m.circles_resource_restore_failed());

  const dismissPost = (row: LinkedPost) =>
    mutateWith(
      () =>
        settled(
          z.mutate(
            mutators.post.dismissLink({
              fromPostId: row.link.fromPostId,
              toPostId: row.link.toPostId,
              kind: row.link.kind,
            }),
          ),
        ),
      m.circles_resource_remove_conversation_failed(),
    );

  const openResource = (row: Resource) => {
    const href = row.resource?.url;
    if (!(href && safeAgentLink(href))) return;
    captureMobileEvent("post_resource_clicked", {
      post_id: post.id,
      group: row.boundBy === "related" ? "related" : "linked",
      provider: row.provider,
    });
    openLink(href);
  };

  const openPost = (row: LinkedPost) =>
    router.push({ pathname: "/conversation/[id]", params: { id: row.postId } });

  if (!enabled || (rows.length === 0 && !removed)) return null;

  return (
    <View testID="postResourcesBlock" className="-mt-2 px-4">
      {rows.length > 0 ? (
        <PostSectionHeader
          testID="postResourcesToggle"
          icon={Link2}
          title={
            rows.length > 1
              ? m.circles_resources_heading_count({ count: rows.length })
              : m.circles_resources_heading()
          }
          open={open}
          onToggle={() => setExpanded(!open)}
        />
      ) : null}
      <View className="gap-1.5 pt-1">
        {open
          ? rows.map((entry) =>
              entry.kind === "resource" ? (
                <ResourceEntry
                  key={entry.key}
                  row={entry.row}
                  canManage={canManage}
                  onOpen={entry.row.resource?.url ? () => openResource(entry.row) : undefined}
                  onUnlink={() => void dismissResource(entry.row)}
                />
              ) : (
                <LinkEntry
                  key={entry.key}
                  row={entry.row}
                  canManage={canManage}
                  onOpen={() => openPost(entry.row)}
                  onUnlink={() => void dismissPost(entry.row)}
                />
              ),
            )
          : null}
        {removed ? (
          <View className="min-h-11 flex-row items-center gap-2 rounded-lg border border-border border-dashed px-2.5 py-2">
            <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground leading-5">
              {m.circles_resource_removed()}
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={pending}
              onPress={() => void restoreResource()}
              hitSlop={{ bottom: 10, left: 8, right: 8, top: 10 }}
              className="h-7 justify-center rounded-md px-2.5 active:bg-muted"
            >
              <Text className="font-medium text-foreground text-xs">
                {m.circles_resource_undo()}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
};
