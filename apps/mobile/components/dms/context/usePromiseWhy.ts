import type { PromiseWhyRequest } from "@/components/chat/extras/PromiseWhySheet";
import type { ChatPromise, PromiseMachineChange } from "@/components/chat/model/promises";
import type { ContextPromise } from "./types";
import { useState } from "react";

const whyPromise = ({
  id,
  text,
  dueAt,
  owner,
  mine,
  state,
  machine,
  canReopen,
  probable,
}: ContextPromise) =>
  ({
    id,
    messageId: id,
    text,
    dueAt,
    ownerName: owner.shortName,
    own: mine,
    state,
    machine,
    canReopen,
    probable,
  }) satisfies ChatPromise;

export const usePromiseWhy = (promises: ReadonlyArray<ContextPromise>) => {
  const [request, setRequest] = useState<PromiseWhyRequest | null>(null);
  const requestKey = request?.key;

  return {
    request,
    citedHref: promises.find(({ id }) => id === request?.promise.id)?.citedHref ?? null,
    show: (promise: ContextPromise, change: PromiseMachineChange) =>
      setRequest((current) => ({
        key: (current?.key ?? 0) + 1,
        promise: whyPromise(promise),
        change,
      })),
    dismiss: () => setRequest((current) => (current?.key === requestKey ? null : current)),
  };
};
