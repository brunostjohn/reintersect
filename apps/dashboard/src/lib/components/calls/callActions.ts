import { m } from "@reintersect/copy/messages";
import { toast } from "svelte-sonner";
import { createMemberCallApi } from "$lib/components/calls/room/callApi";

export const endCall = (callId: string) =>
  createMemberCallApi({ callId })
    .end()
    .catch(() => {
      toast.error(m.calls_end_failed({ noun: "meeting" }));
    });

export const retryCallProcessing = (callId: string) =>
  createMemberCallApi({ callId })
    .retryProcessing()
    .catch(() => {
      toast.error(m.calls_retry_processing_failed());
    });
