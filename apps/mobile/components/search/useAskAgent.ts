import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { looksLikeQuestion } from "@reintersect/effect/clientUtils";
import { mutators } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useAgentModelProviderGate } from "@/hooks/agents/useAgentModelProviderGate";
import { buildGenerationArgs } from "@/lib/agents/generation";
import { readAgentModelSelection, useAgentModels } from "@/lib/agents/model";
import { captureMobileEvent } from "@/lib/analytics";
import { auth } from "@/lib/auth";
import { dev } from "@/lib/constants";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

export const useAskAgent = (query: string) => {
  const router = useRouter();
  const zero = useZero();
  const models = useAgentModels();
  const { data: session } = auth.useSession();
  const selected = readAgentModelSelection(models.data?.models ?? [], {
    userId: session?.user.id,
    orgId: session?.session.activeOrganizationId ?? undefined,
  });
  const gate = useAgentModelProviderGate(selected?.model.provider);
  const [pending, setPending] = useState(false);

  const start = async (model: NonNullable<typeof selected>) => {
    const id = createId();
    const outcome = observeMutation(() =>
      zero.mutate(
        mutators.ai.startGeneration(
          buildGenerationArgs({
            conversationId: id,
            model: model.model,
            reasoningEffort: model.reasoningEffort,
            text: query,
            attachmentIds: [],
            autoShare: "share",
          }),
        ),
      ),
    );
    void outcome.confirmed.then((confirmed) => {
      if (confirmed) {
        captureMobileEvent("search_agent_asked", {
          query_length: query.length,
          question_detected: looksLikeQuestion(query),
          search_mode: dev ? "keyword" : "hybrid",
        });
        return;
      }
      haptics.error();
      showToast({ title: m.palette_start_agent_chat_failed(), kind: "error" });
    });
    const applied = await outcome.applied;
    setPending(false);
    if (applied) router.push({ pathname: "/agent/[id]", params: { id } });
  };

  const ask = () => {
    if (pending || query.length === 0) return;
    if (!selected) {
      router.push("/settings/agents/providers");
      return;
    }
    if (!gate.ready) return;
    setPending(true);
    void start(selected);
  };

  const blocked = selected !== undefined && gate.blockedBy !== null && gate.blockedBy !== "loading";

  return {
    ask,
    available: selected === undefined || gate.ready,
    notice: blocked
      ? {
          blockedBy: gate.blockedBy,
          requiredProvider: selected?.model.provider,
          staleProviders: gate.staleProviders,
        }
      : null,
  };
};
