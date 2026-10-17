import type { ReactNode } from "react";
import type { DecisionSheetMode } from "@/components/posts/decisionState";
import type { DecisionRequestSource } from "@/components/posts/useDecisionRequest";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { JsonContentSchema, plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { mutators } from "@reintersect/zero";
import { Option, Schema } from "effect";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { DecisionResolveSheet } from "@/components/posts/DecisionResolveSheet";
import { deriveDecisionState, staleDelayFor } from "@/components/posts/decisionState";
import { isInCircle, useOptionalPost } from "@/components/posts/postContext";
import {
  reportDecisionFailure,
  useDecisionRequest,
  useDecisionsEnabled,
} from "@/components/posts/useDecisionRequest";
import { confirmDestructive } from "@/lib/confirm";

export type DecisionIntent = "decide" | "update" | "retry";

interface SheetRequest {
  mode: DecisionSheetMode;
  source: DecisionRequestSource;
}

interface RemovalTarget {
  expectedDecisionId: string | null;
  expectedDecisionRunId: string | null;
}

const sheetRequest = (intent: DecisionIntent, decided: boolean): SheetRequest => {
  if (intent === "retry") return { mode: "retry", source: "retry" };
  if (intent === "update") return { mode: "update", source: "update_dialog" };
  return { mode: decided ? "update" : "resolve", source: "resolve_dialog" };
};

const notePlainText = (note: unknown) =>
  Option.match(Schema.decodeUnknownOption(JsonContentSchema)(note), {
    onNone: () => "",
    onSome: plainTextFromContent,
  });

const useDecisionClock = (run: { status: string; updatedAt: number } | null | undefined) => {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const delay = staleDelayFor({ run, now: Date.now() });
    if (delay === null) return;
    const timeout = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timeout);
  }, [run]);

  return now;
};

const useDecisionContextValue = () => {
  const post = useOptionalPost();
  const z = useZero();
  const flagEnabled = useDecisionsEnabled();
  const writable = useCircleWritable();
  const requestDecision = useDecisionRequest();
  const [request, setRequest] = useState<SheetRequest | null>(null);
  const [note, setNote] = useState("");
  const session = useRef(0);

  const decision = post?.currentDecision ?? null;
  const run = post?.latestDecisionRun ?? null;
  const decided = decision !== null;
  const now = useDecisionClock(run);
  const state = deriveDecisionState({ decided, run, now });
  const inCircle = post !== undefined && isInCircle(post);
  const canManage = writable && (flagEnabled || decided);

  const open = (intent: DecisionIntent) => {
    if (!canManage || state.running) return;
    const next = sheetRequest(intent, decided);
    session.current += 1;
    if (next.mode === "retry" && note.trim() === "") setNote(notePlainText(run?.resolutionNote));
    setRequest(next);
  };

  const close = () => {
    session.current += 1;
    setRequest(null);
  };

  const submit = () => {
    if (!request || state.running) return;
    const submitted = { request, note };
    session.current += 1;
    const closed = session.current;
    setRequest(null);
    setNote("");
    void requestDecision({
      note: submitted.note,
      source: submitted.request.source,
      mode: submitted.request.mode,
    }).then((confirmed) => {
      if (confirmed || session.current !== closed) return;
      setNote(submitted.note);
      setRequest(submitted.request);
    });
  };

  const resolveWithReply = (replyId: string) => {
    if (!canManage) return;
    void requestDecision({
      anchorReplyId: replyId,
      mode: "reply_and_resolve",
      note: "",
      source: "reply_menu",
    });
  };

  const removeRun = ({ expectedDecisionId, expectedDecisionRunId }: RemovalTarget) => {
    if (!post) return;
    const { client, server } = z.mutate(
      mutators.decision.remove({ postId: post.id, expectedDecisionId, expectedDecisionRunId }),
    );
    void client
      .then((result) => {
        if (result.type === "error") reportDecisionFailure(new Error(result.error.message));
      })
      .catch(reportDecisionFailure);
    void server
      .then((result) => {
        if (result.type === "error") reportDecisionFailure(new Error(result.error.message));
      })
      .catch(reportDecisionFailure);
  };

  const remove = () =>
    confirmDestructive({
      title: m.circles_remove_decision_title(),
      message: state.updating
        ? m.circles_remove_decision_cancels_update()
        : m.circles_remove_decision_description(),
      confirmLabel: m.circles_remove_decision_action(),
      onConfirm: () =>
        removeRun({
          expectedDecisionId: decision?.id ?? null,
          expectedDecisionRunId: run?.id ?? null,
        }),
    });

  const cancelRun = () => {
    if (run) removeRun({ expectedDecisionId: null, expectedDecisionRunId: run.id });
  };

  return {
    value: {
      ...state,
      decided,
      available: inCircle && canManage,
      canManage,
      open,
      resolveWithReply,
      remove,
      cancelRun,
    },
    sheet: { request, note, setNote, close, submit },
  };
};

export type PostDecisionValue = ReturnType<typeof useDecisionContextValue>["value"];

const PostDecisionContext = createContext<PostDecisionValue | null>(null);

export const usePostDecision = () => {
  const value = useContext(PostDecisionContext);
  if (!value) throw new Error("usePostDecision must be used within PostDecisionProvider");
  return value;
};

export const PostDecisionProvider = ({ children }: { children: ReactNode }) => {
  const { value, sheet } = useDecisionContextValue();

  return (
    <PostDecisionContext.Provider value={value}>
      {children}
      <DecisionResolveSheet
        open={sheet.request !== null}
        mode={sheet.request?.mode ?? "resolve"}
        note={sheet.note}
        onChangeNote={sheet.setNote}
        onClose={sheet.close}
        onConfirm={sheet.submit}
      />
    </PostDecisionContext.Provider>
  );
};
