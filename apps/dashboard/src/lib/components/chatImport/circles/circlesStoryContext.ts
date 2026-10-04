import type { AuthContext } from "$lib/components/authGuard/types";
import { m } from "@reintersect/copy/messages";
import { setIsPhoneContext } from "@reintersect/ui";
import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
import { getContext, setContext } from "svelte";
import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import {
  FakeOnboardingFlow,
  provideFakeOnboardingFlow,
} from "$lib/story/flows/fakeOnboardingFlow.svelte";

const ZERO_MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");

export const provideCirclesStoryContext = (importRow: unknown) => {
  setContext<AuthContext>(AUTH_CTX_KEY, {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });
  setIsPhoneContext();
  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setStoryZero((queryName) => ({
    current: queryName === "chatImports.current" ? importRow : undefined,
    details: COMPLETE,
  }));
  setContext(ZERO_MUTATION_REPORTER_KEY, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    ...getContext<object>(ZERO_CONTEXT_KEY),
    mutateRaw: () => ({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    }),
  });
  provideFakeOnboardingFlow(
    new FakeOnboardingFlow({
      slug: "import",
      steps: () => [
        {
          slug: "import",
          index: 0,
          path: "/onboarding/slack",
          required: false,
          label: m.chat_import_picker_step_label(),
        },
      ],
      fromSettings: true,
      hasMember: () => true,
      onFinish: () => undefined,
    }),
  );
};
