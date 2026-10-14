<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import type {
    StoryCircleMember,
    StoryRows,
    StoryWorkspaceMember,
  } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import { Array, Order, pipe, Schema } from "effect";
  import { setContext } from "svelte";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import { addMembersDialogState } from "$lib/components/teams/addMembersDialogState.svelte";
  import {
    circleMemberList,
    personMatches,
    STORY_CIRCLE_ID,
    STORY_CIRCLE_MEMBERS,
    STORY_MANY_MEMBERS,
    settledView,
    storyCircleMember,
  } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

  type StoryMemberRole = StoryCircleMember["role"];

  interface StoryMutationRequest {
    args?: {
      memberId?: string;
      members?: ReadonlyArray<{ id: string; memberId: string; role: StoryMemberRole }>;
      role?: StoryMemberRole;
    };
    mutator?: { mutatorName?: string };
  }

  interface Props {
    children: Snippet;
    circleMembers?: StoryCircleMember[];
    workspaceMembers?: ReadonlyArray<StoryWorkspaceMember>;
    open?: boolean;
    state?: "populated" | "loading" | "error" | "empty";
  }

  const InviteSearchArgs = Schema.Struct({
    search: Schema.optional(Schema.String),
    limit: Schema.Number,
  });

  const STORY_CIRCLE = {
    id: STORY_CIRCLE_ID,
    emoji: "🎛️",
    name: "Design systems",
    slug: "design-systems",
  };

  const NEWEST_FIRST = Order.mapInput(
    Order.reverse(Order.number),
    (member: StoryWorkspaceMember) => member.createdAt,
  );

  let {
    children,
    circleMembers = $bindable([...STORY_CIRCLE_MEMBERS]),
    workspaceMembers = STORY_MANY_MEMBERS,
    open = false,
    state: fixtureState = "populated",
  }: Props = $props();

  function fixtureRows<Row>(rows: ReadonlyArray<Row>): StoryRows<Row> {
    if (fixtureState === "loading" || fixtureState === "error") return fixtureState;
    if (fixtureState === "empty") return [];

    return rows;
  }

  const memberList = $derived(circleMemberList(fixtureRows(circleMembers)));
  const inviteViews = $derived.by(() => {
    const rows = fixtureRows(workspaceMembers);
    const joined = new Map(circleMembers.map((teamMember) => [teamMember.memberId, teamMember]));
    const views = new Map<string, StoryZeroView>();

    return (args: unknown) => {
      const key = JSON.stringify(args);
      const cached = views.get(key);

      if (cached !== undefined) return cached;

      const { search, limit } = Schema.decodeUnknownSync(InviteSearchArgs)(args);
      const matches = pipe(
        rows === "loading" || rows === "error" ? [] : rows,
        Array.filter((member) => personMatches(member.user, search)),
        Array.sort(NEWEST_FIRST),
        Array.take(limit),
        Array.map((member) => ({ ...member, teamMember: joined.get(member.id) })),
      );
      const view = settledView(rows, matches);
      views.set(key, view);

      return view;
    };
  });

  const viewFor = (queryName: string | undefined, args: unknown): StoryZeroView => {
    if (queryName === "circles.findBySlug") return settledView(fixtureRows([]), STORY_CIRCLE);
    if (queryName === "circles.memberPage") return memberList.page(args);
    if (queryName === "circles.memberRow") return memberList.single(args);
    if (queryName === "orgs.circleInviteSearch") return inviteViews(args);

    return { current: undefined, details: COMPLETE };
  };

  const addMembers = (additions: NonNullable<StoryMutationRequest["args"]>["members"] = []) => {
    circleMembers = [
      ...circleMembers,
      ...additions.flatMap((entry) => {
        const member = workspaceMembers.find(({ id }) => id === entry.memberId);

        return member ? [storyCircleMember(member, entry.role, 0)] : [];
      }),
    ];
  };

  const mutationResult = (request: StoryMutationRequest) => {
    const mutatorName = request.mutator?.mutatorName;
    const { args } = request;

    switch (mutatorName) {
      case "teamMember.batchAdd":
        addMembers(args?.members);
        break;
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
    context: STORY_ZERO_SESSION,
    current: { preload: () => ({ cleanup: () => undefined, complete: Promise.resolve() }) },
    destroyView: () => undefined,
    materialize: (
      ...materializeArgs: [unknown, () => void, unknown, unknown, string | undefined]
    ) => {
      const [, , , args, queryName] = materializeArgs;

      return {
        get current() {
          return viewFor(queryName, args).current;
        },
        get details() {
          return viewFor(queryName, args).details;
        },
        destroy: () => undefined,
        updateTTL: () => undefined,
      };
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
