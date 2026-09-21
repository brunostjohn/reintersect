<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { Snippet } from "svelte";
  import { setContext } from "svelte";
  import { addMembersDialogState } from "$lib/components/teams/addMembersDialogState.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";

  type OrgMember = QueryResultType<
    typeof import("@reintersect/zero").queries.orgs.orgMembers
  >[number];
  type CircleMember = QueryResultType<
    typeof import("@reintersect/zero").queries.circles.members
  >[number];
  type StoryMemberRole = "admin" | "member" | "owner";

  interface StoryMutationRequest {
    args?: {
      memberId?: string;
      members?: Array<{ id: string; memberId: string; role: StoryMemberRole }>;
      role?: StoryMemberRole;
    };
    mutator?: { mutatorName?: string };
  }

  interface Props {
    children: Snippet;
    circleMembers?: CircleMember[];
    open?: boolean;
    state?: "populated" | "loading" | "error" | "empty";
  }

  const user = (id: string, firstName: string, lastName: string) =>
    ({
      id: `user-${id}`,
      firstName,
      lastName,
      name: `${firstName} ${lastName}`,
      email: `${id}@example.com`,
      image: null,
    }) as NonNullable<OrgMember["user"]>;

  const members = [
    { id: "member-fabia", userId: "user-fabia", user: user("fabia", "Fabia", "Becaus") },
    { id: "member-bruno", userId: "user-bruno", user: user("bruno", "Bruno", "St John") },
  ] as OrgMember[];
  const initialCircleMembers = [
    {
      id: "circle-member-fabia",
      memberId: "member-fabia",
      role: "member",
      member: members[0],
    },
  ] as CircleMember[];

  let {
    children,
    circleMembers = $bindable(initialCircleMembers),
    open = false,
    state: fixtureState = "populated",
  }: Props = $props();

  const view = (getCurrent: () => unknown) => ({
    get current() {
      if (fixtureState === "loading" || fixtureState === "error") return undefined;
      return getCurrent();
    },
    get details() {
      if (fixtureState === "loading") return { type: "unknown" as const };
      if (fixtureState === "error") {
        return { type: "error" as const, error: { message: "Members unavailable" } };
      }
      return { type: "complete" as const };
    },
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  const mutationResult = (request: StoryMutationRequest) => {
    const mutatorName = request.mutator?.mutatorName;
    const { args } = request;

    switch (mutatorName) {
      case "teamMember.batchAdd": {
        const additions = args?.members ?? [];
        circleMembers = [
          ...circleMembers,
          ...additions.flatMap((entry) => {
            const member = members.find(({ id }) => id === entry.memberId);
            return member
              ? [
                  {
                    id: entry.id,
                    memberId: entry.memberId,
                    role: entry.role,
                    member,
                  } as CircleMember,
                ]
              : [];
          }),
        ];
        break;
      }
      case "teamMember.updateRole":
        if (args?.memberId && args.role) {
          const { role } = args;
          circleMembers = circleMembers.map((teamMember) =>
            teamMember.memberId === args.memberId ? { ...teamMember, role } : teamMember,
          );
        }
        break;
      case "teamMember.remove":
        if (args?.memberId) {
          circleMembers = circleMembers.filter(({ memberId }) => memberId !== args.memberId);
        }
        break;
      default:
        throw new Error(`Unsupported add-members story mutation: ${mutatorName ?? "unknown"}`);
    }

    return {
      client: Promise.resolve({ type: "success" as const }),
      server: Promise.resolve({ type: "success" as const }),
    };
  };

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: { memberId: "member-story", orgId: "organization-story", userId: "user-story" },
    current: {},
    destroyView: () => undefined,
    materialize: (...args: [unknown, () => void, unknown, unknown, string | undefined]) => {
      const [, , , , queryName] = args;
      if (queryName === "circles.thisCircle")
        return view(() => ({
          id: "circle-story",
          emoji: "🎛️",
          name: "Design systems",
          slug: "design-systems",
        }));
      if (queryName === "circles.members") {
        return view(() => (fixtureState === "empty" ? [] : circleMembers));
      }

      return view(() => (fixtureState === "empty" ? [] : members));
    },
    mutate: mutationResult,
  });

  $effect(() => {
    if (!open) return;

    addMembersDialogState.slug = "design-systems";
    addMembersDialogState.open = true;

    return () => {
      addMembersDialogState.open = false;
      addMembersDialogState.slug = null;
    };
  });
</script>

<main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
  <div class="mx-auto max-w-lg">{@render children()}</div>
</main>
