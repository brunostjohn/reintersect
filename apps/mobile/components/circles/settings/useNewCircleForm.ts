import type { MutatorResult } from "@reintersect/database/zero";
import type { CircleVisibilityChoice } from "@/components/circles/VisibilityOption";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import slugify from "slugify";
import { haptics } from "@/lib/haptics";
import { runMutation } from "@/lib/runMutation";

const settleMutation = async ({ client, server }: MutatorResult) => {
  const clientResult = await client;
  if (clientResult.type === "error") throw new Error(clientResult.error.message);
  const serverResult = await server;
  if (serverResult.type === "error") throw new Error(serverResult.error.message);
};

const SLUG_PATTERN = /^[a-z0-9-]+$/;
const DEFAULT_EMOJIS = ["👋", "👍", "👏", "👐", "👋", "👾", "💻", "👫", "🌎", "📈"];

export const useNewCircleForm = () => {
  const router = useRouter();
  const z = useZero();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [emoji, setEmoji] = useState(
    () => DEFAULT_EMOJIS[Math.floor(Math.random() * DEFAULT_EMOJIS.length)] ?? "👋",
  );
  const [visibility, setVisibility] = useState<CircleVisibilityChoice>("public");
  const [memberIds, setMemberIds] = useState<ReadonlyArray<string>>([]);
  const [pending, setPending] = useState(false);
  const mounted = useRef(true);

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const trimmedSlug = slug.trim();
  const [existing] = useQuery(
    trimmedSlug.length > 0 && queries.circles.findBySlug({ teamSlug: trimmedSlug }),
  );
  const taken = Boolean(existing);
  const slugInvalid = trimmedSlug.length > 0 && !SLUG_PATTERN.test(trimmedSlug);
  const submittable =
    name.trim().length > 0 && trimmedSlug.length > 0 && !slugInvalid && !taken && !pending;

  const finishSetup = (teamId: string) => {
    const trimmedDescription = description.trim();
    if (trimmedDescription.length > 0)
      runMutation(
        z.mutate(mutators.team.updateDescription({ description: trimmedDescription, id: teamId })),
      );
    if (visibility === "private" && memberIds.length > 0)
      runMutation(
        z.mutate(
          mutators.teamMember.batchAdd({
            createdAt: Date.now(),
            members: memberIds.map((memberId) => ({
              id: createId(),
              memberId,
              role: "member" as const,
            })),
            slug: trimmedSlug,
          }),
        ),
      );
  };

  const submit = async () => {
    if (!submittable) return;
    setPending(true);
    const teamId = createId();
    try {
      await settleMutation(
        z.mutate(
          mutators.team.create({
            createdAt: Date.now(),
            emoji,
            id: teamId,
            name: name.trim(),
            slug: trimmedSlug,
            teamMemberId: createId(),
            visibility,
          }),
        ),
      );
      finishSetup(teamId);
      haptics.success();
      if (mounted.current) router.replace(`/circle/${trimmedSlug}`);
    } catch (error) {
      captureException(error);
      if (mounted.current)
        Alert.alert(
          m.mobile_circle_new_couldn_t_create_circle(),
          m.mobile_circle_new_something_went_wrong_please_try(),
        );
    } finally {
      if (mounted.current) setPending(false);
    }
  };

  return {
    description,
    emoji,
    memberIds,
    name,
    pending,
    setDescription,
    setEmoji,
    setMemberIds,
    setName: (next: string) => {
      setName(next);
      setSlug(slugify(next, { lower: true, strict: true, trim: true }).replace(/-+/g, "-"));
    },
    setSlug: (next: string) => setSlug(next.toLowerCase()),
    setVisibility,
    slug,
    slugInvalid,
    submit,
    submittable,
    taken,
    visibility,
  };
};
