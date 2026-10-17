import type { MutatorResult } from "@reintersect/database/zero";
import type { TeamKind } from "@reintersect/effect/schema";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { createCircleSlugSuffixes } from "@reintersect/zero/helpers";
import { captureException } from "@sentry/react-native";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useCircleChatEnabled } from "@/hooks/useCircleChatFlag";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";
import { availableCircleSlug, circleNameSlug } from "./circleSlug";

const settleMutation = async ({ client, server }: MutatorResult) => {
  const clientResult = await client;
  if (clientResult.type === "error") throw new Error(clientResult.error.message);
  const serverResult = await server;
  if (serverResult.type === "error") throw new Error(serverResult.error.message);
};

const DEFAULT_EMOJIS = ["👋", "👍", "👏", "👐", "👋", "👾", "💻", "👫", "🌎", "📈"];

const randomEmoji = () => DEFAULT_EMOJIS[Math.floor(Math.random() * DEFAULT_EMOJIS.length)] ?? "👋";

export const useNewCircleForm = (external: boolean) => {
  const router = useRouter();
  const z = useZero();
  const circleChat = useCircleChatEnabled();
  const kindChoice = !external && circleChat;
  const [createdId] = useState(createId);
  const [slugSuffixes, setSlugSuffixes] = useState(createCircleSlugSuffixes);
  const [name, setName] = useState("");
  const [nameEdited, setNameEdited] = useState(false);
  const [emoji, setEmoji] = useState(randomEmoji);
  const [kind, setKind] = useState<TeamKind>("chat");
  const [isPrivate, setIsPrivate] = useState(false);
  const [pending, setPending] = useState(false);
  const mounted = useRef(true);
  const [memberships, details] = useQuery(queries.circles.myCircles());
  const circlesReady = details.type === "complete";
  const trimmedName = name.trim();
  const baseSlug = circleNameSlug(name);
  const previewSlug = availableCircleSlug({
    slug: baseSlug,
    suffixes: slugSuffixes,
    occupied: memberships.flatMap(({ team }) => (team && team.id !== createdId ? [team.slug] : [])),
  });
  const submittable =
    !pending && circlesReady && previewSlug !== undefined && trimmedName.length > 0;
  const urlPreview =
    trimmedName.length > 0 && previewSlug !== undefined && previewSlug !== baseSlug
      ? previewSlug
      : undefined;

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (circlesReady && previewSlug === undefined && !pending) {
      setSlugSuffixes(createCircleSlugSuffixes());
    }
  }, [circlesReady, previewSlug, pending]);

  const createCircle = async () => {
    await settleMutation(
      z.mutate(
        mutators.team.create({
          createdAt: Date.now(),
          emoji,
          external,
          id: createdId,
          name: trimmedName,
          slug: baseSlug,
          slugSuffixes,
          teamMemberId: createId(),
          visibility: isPrivate ? "private" : "public",
          ...(kindChoice ? { kind } : {}),
        }),
      ),
    );
    const circle = await z.run(queries.circles.byId({ circleId: createdId }), {
      type: "complete",
    });
    if (circle === undefined) throw new Error("Created circle unavailable");

    return circle.slug;
  };

  const submit = async () => {
    if (!submittable) return;
    setPending(true);
    try {
      const slug = await createCircle();
      haptics.success();
      if (mounted.current) router.replace(`/circle/${slug}`);
    } catch (error) {
      captureException(error);
      if (mounted.current) {
        setSlugSuffixes(createCircleSlugSuffixes());
        showToast({ kind: "error", title: m.sidebar_circles_create_failed() });
      }
    } finally {
      if (mounted.current) setPending(false);
    }
  };

  return {
    emoji,
    isPrivate,
    kind,
    kindChoice,
    name,
    nameError:
      nameEdited && trimmedName.length === 0 ? m.sidebar_circles_form_name_required() : undefined,
    pending,
    setEmoji,
    setIsPrivate,
    setKind,
    setName: (next: string) => {
      setNameEdited(true);
      setName(next);
    },
    submit,
    submittable,
    urlPreview,
  };
};
