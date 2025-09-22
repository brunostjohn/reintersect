import { auth } from "$lib/authClient";
import { createQuery } from "@tanstack/svelte-query";
import type { Member } from "@reintersect/database";
import type { AuthContext } from "./AuthGuard.svelte";
import { edenRaw } from "$lib/backendClient";
import { captureException } from "@sentry/sveltekit";
import { dev } from "$app/environment";

type TAuthClient = typeof auth;
type SessionData = TAuthClient["$Infer"]["Session"] & { member?: Member } & {
  novuHash?: string;
  featurebaseHash?: string;
  featurebaseToken?: string;
  intercomHash?: string;
  intercomToken?: string;
};

export const createAuthQuery = () =>
  createQuery<SessionData>({
    queryKey: ["authContext"],
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: true,
    refetchIntervalInBackground: true,
    refetchInterval: 30 * 1000,
    queryFn: async () => {
      const session = await auth.getSession({
        fetchOptions: { throw: true },
      });

      try {
        const member = (await auth.organization.getActiveMember({
          fetchOptions: { throw: true },
        })) as unknown as Member;

        const hashes = {
          novuHash: undefined,
          featurebaseHash: undefined,
          featurebaseToken: undefined,
          intercomHash: undefined,
          intercomToken: undefined,
        } as Partial<AuthContext>;

        const [
          { data: novuData, error: novuError },
          { data: featurebaseData, error: featurebaseError },
          { data: intercomData, error: intercomError },
        ] = await Promise.all([
          edenRaw.member.novu.get(),
          edenRaw.member.featurebase.get(),
          edenRaw.member.intercom.get(),
        ]);

        if (novuData) {
          hashes.novuHash = novuData.hash;
        }

        if (featurebaseData) {
          hashes.featurebaseHash = featurebaseData.userHash;
          hashes.featurebaseToken = featurebaseData.token;
        }

        if (intercomData) {
          hashes.intercomHash = intercomData.hash;
          hashes.intercomToken = intercomData.token;
        }

        const errors = [novuError, featurebaseError, intercomError].filter(Boolean);

        if (errors.length > 0) {
          errors.forEach((error) => {
            if (dev) console.error(error);

            captureException(new Error("Failed to get hashes", { cause: error }));
          });
        }

        return { ...session, member, ...hashes } as SessionData;
      } catch {
        return session;
      }
    },
  });
