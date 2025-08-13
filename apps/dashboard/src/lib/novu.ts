import { derived } from "svelte/store";
import { Novu } from "@novu/js";
import { eden } from "$lib/backendClient";
import { useSession } from "./hooks/session.svelte";
import { PUBLIC_NOVU_APPLICATION_ID, PUBLIC_NOVU_DEV_APPLICATION_ID } from "$env/static/public";
import { dev } from "$app/environment";

let novuQuery: ReturnType<typeof eden.member.novu.get.createQuery> | null = null;
let sessionQuery: ReturnType<typeof useSession> | null = null;
let novuStore: ReturnType<typeof createNovuStore> | null = null;
let novu: Novu | null = null;

const createNovuStore = (novuQuery: ReturnType<typeof eden.member.novu.get.createQuery>) =>
  derived([sessionQuery!, novuQuery], ([$session, $novuQuery]) => {
    if (!$novuQuery.data || !$session.data) {
      novu = null;
      return null;
    }

    novu = new Novu({
      subscriber: $session.data.member?.id!,
      subscriberHash: $novuQuery.data.hash,
      applicationIdentifier: dev ? PUBLIC_NOVU_DEV_APPLICATION_ID : PUBLIC_NOVU_APPLICATION_ID,
    });

    return novu;
  });

export const useNovu = () => {
  if (!novuQuery) {
    novuQuery = eden.member.novu.get.createQuery();
  }

  if (!sessionQuery) {
    sessionQuery = useSession();
  }

  if (!novuStore) {
    novuStore = createNovuStore(novuQuery);
  }

  return novuStore;
};
