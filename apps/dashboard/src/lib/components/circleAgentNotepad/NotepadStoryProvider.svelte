<script module lang="ts">
  import type { CircleAgentLevel } from "@reintersect/effect/schema";
  import type { StoryNotepadCircle } from "./notepadStoryFixtures";

  export type StoryRows<TRow> = "loading" | "error" | ReadonlyArray<TRow>;

  export interface StoryNotepadTeam {
    readonly circle: StoryNotepadCircle;
    readonly level: CircleAgentLevel | null;
    readonly external?: boolean;
    readonly connected?: boolean;
  }

  interface CreatedRow {
    readonly id: string;
    readonly createdAt: number;
  }
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { StoryNoteRow, StoryRoutineRow, StoryWatchRow } from "./notepadStoryFixtures";
  import { CircleAgentLevelSchema } from "@reintersect/effect/schema";
  import { Toaster } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array, Schema } from "effect";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import {
    STORY_NOTEPAD_CIRCLES,
    STORY_NOTEPAD_ORG_ID,
    STORY_SOURCE_CARDS,
    storyByCreation,
    storyCreatedAtPage,
  } from "./notepadStoryFixtures";

  interface Props {
    children: Snippet;
    theme?: StoryTheme;
    notes?: StoryRows<StoryNoteRow>;
    routines?: StoryRows<StoryRoutineRow>;
    watches?: StoryRows<StoryWatchRow>;
    pool?: "usable" | "missing" | "loading";
    sources?: "ready" | "loading" | "missing";
    workspaceRole?: "admin" | "member";
    circleRole?: "admin" | "member";
    joined?: boolean;
    circles?: "ready" | "loading" | "error";
    team?: StoryNotepadTeam;
    failMutations?: boolean;
  }

  const {
    children,
    theme = "dark",
    notes = [],
    routines = [],
    watches = [],
    pool = "usable",
    sources = "ready",
    workspaceRole = "admin",
    circleRole = "admin",
    joined = true,
    circles = "ready",
    team = { circle: STORY_NOTEPAD_CIRCLES.launch, level: null },
    failMutations = false,
  }: Props = $props();

  const STORY_SESSION = {
    memberId: "cstorymemberself",
    orgId: STORY_NOTEPAD_ORG_ID,
    userId: "user-story",
  };

  const IdArgs = Schema.Struct({ id: Schema.String });
  const TeamArgs = Schema.Struct({ teamId: Schema.String });
  const PostArgs = Schema.Struct({ postId: Schema.String });
  const CircleArgs = Schema.Struct({ circleId: Schema.String });
  const LevelArgs = Schema.Struct({ level: Schema.NullOr(CircleAgentLevelSchema) });
  const EditArgs = Schema.Struct({ id: Schema.String, text: Schema.String });

  const appShell = setAppShellContext();
  const removed = new Set<string>();
  const edits = new Map<string, string>();
  const views = new Map<string, { current: unknown; details: unknown }>();

  let version = $state(0);
  let storedLevel = $state<CircleAgentLevel | null | undefined>();

  function settled<TRow>(rows: StoryRows<TRow>, build: (rows: ReadonlyArray<TRow>) => unknown) {
    if (rows === "loading") return { current: undefined, details: UNKNOWN };
    if (rows === "error") return { current: undefined, details: ERRORED };

    return { current: build(rows), details: COMPLETE };
  }

  const live = <TRow extends CreatedRow>(rows: ReadonlyArray<TRow>) =>
    Array.sort(
      Array.filter(rows, ({ id }) => !removed.has(id)),
      storyByCreation,
    );

  const liveNotes = (rows: ReadonlyArray<StoryNoteRow>) =>
    Array.map(live(rows), (note) => {
      const text = edits.get(note.id);

      return text === undefined ? note : { ...note, text, editedAt: Date.now() };
    });

  const inCircle = (teamId: string) => (note: StoryNoteRow) =>
    note.audience === "circle" ? note.teamId === teamId : note.anchorTeamId === teamId;

  const workspaceNotes = (rows: ReadonlyArray<StoryNoteRow>) =>
    Array.filter(liveNotes(rows), ({ audience }) => audience === "workspace");

  const teamRow = () => ({
    ...team.circle,
    description: null,
    image: null,
    external: team.external ?? false,
    joinPolicy: "open",
    kind: "chat",
    orgId: STORY_NOTEPAD_ORG_ID,
    agentLevel: storedLevel === undefined ? team.level : storedLevel,
    connectPeer: team.connected ? { id: "cstorypeer", connection: { peers: [] } } : undefined,
    teamMembers: [],
    bookmarks: [],
  });

  const poolView = () => {
    if (pool === "loading") return { current: undefined, details: UNKNOWN };

    const usable = pool === "usable";

    return {
      current: { organizationId: STORY_NOTEPAD_ORG_ID, claudeUsable: usable, codexUsable: false },
      details: COMPLETE,
    };
  };

  const sourceView = (args: unknown) => {
    if (sources === "loading") return { current: undefined, details: UNKNOWN };

    const { postId } = Schema.decodeUnknownSync(PostArgs)(args);
    const card =
      sources === "ready" ? STORY_SOURCE_CARDS.find(({ id }) => id === postId) : undefined;

    return { current: card, details: COMPLETE };
  };

  const myCircles = () =>
    settled(circles === "ready" ? Object.values(STORY_NOTEPAD_CIRCLES) : circles, (rows) =>
      Array.map(rows, (circle) => ({
        id: `team-member-${circle.id}`,
        teamId: circle.id,
        memberId: STORY_SESSION.memberId,
        role: circleRole,
        joinedAt: joined ? 1 : null,
        team: circle,
      })),
    );

  const buildView = (queryName: string | undefined, args: unknown) => {
    switch (queryName) {
      case "circleAgentNotepad.circleNotes":
        return settled(notes, (rows) => {
          const { teamId } = Schema.decodeUnknownSync(TeamArgs)(args);

          return Array.reverse(Array.filter(liveNotes(rows), inCircle(teamId)));
        });
      case "circleAgentNotepad.workspaceNotesPage":
        return settled(notes, (rows) => storyCreatedAtPage(workspaceNotes(rows), args));
      case "circleAgentNotepad.noteRow":
        return settled(notes, (rows) =>
          liveNotes(rows).find(({ id }) => id === Schema.decodeUnknownSync(IdArgs)(args).id),
        );
      case "circleAgentNotepad.circleRoutines":
        return settled(routines, (rows) =>
          Array.filter(
            live(rows),
            (row) => row.teamId === Schema.decodeUnknownSync(TeamArgs)(args).teamId,
          ),
        );
      case "circleAgentNotepad.circleWatches":
        return settled(watches, (rows) =>
          Array.filter(
            live(rows),
            (row) => row.teamId === Schema.decodeUnknownSync(TeamArgs)(args).teamId,
          ),
        );
      case "modelPool.status":
        return poolView();
      case "circleChat.relatedCard":
        return sourceView(args);
      case "circles.thisCircle":
      case "circles.findBySlug":
        return { current: teamRow(), details: COMPLETE };
      case "circles.myCircles":
        return myCircles();
      case "circles.byId":
        return {
          current: Object.values(STORY_NOTEPAD_CIRCLES).find(
            ({ id }) => id === Schema.decodeUnknownSync(CircleArgs)(args).circleId,
          ),
          details: COMPLETE,
        };
      case "circles.meMember":
        return {
          current: { id: "cstoryteammember", role: circleRole, joinedAt: joined ? 1 : null },
          details: COMPLETE,
        };
      case "people.meMember":
        return {
          current: { id: STORY_SESSION.memberId, role: workspaceRole },
          details: COMPLETE,
        };
      default:
        return { current: undefined, details: COMPLETE };
    }
  };

  const viewFor = (queryName: string | undefined, args: unknown) => {
    const key = `${version}:${queryName}:${JSON.stringify(args)}`;
    const cached = views.get(key);

    if (cached !== undefined) return cached;

    const view = buildView(queryName, args);
    views.set(key, view);

    return view;
  };

  const applyMutation = (mutatorName: string, args: unknown) => {
    switch (mutatorName) {
      case "team.setCircleAgentLevel":
        storedLevel = Schema.decodeUnknownSync(LevelArgs)(args).level;
        break;
      case "circleAgentNotepad.editNote": {
        const { id, text } = Schema.decodeUnknownSync(EditArgs)(args);
        edits.set(id, text);
        break;
      }
      case "circleAgentNotepad.deleteNote":
      case "circleAgentNotepad.cancelRoutine":
      case "circleAgentNotepad.cancelWatch":
        removed.add(Schema.decodeUnknownSync(IdArgs)(args).id);
        break;
    }

    version += 1;
  };

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setStoryZero(
    viewFor,
    ({ mutatorName, args }) => {
      if (failMutations) return Promise.reject(new Error("The sync connection dropped"));

      applyMutation(mutatorName, args);

      return Promise.resolve();
    },
    STORY_SESSION,
  );
</script>

<QueryClientProvider client={queryClient}>
  <main
    bind:this={appShell.mainContent}
    class="h-dvh overflow-y-auto overscroll-contain bg-background text-foreground"
  >
    <PrimitiveStoryFrame {theme} width="main"> {@render children()} </PrimitiveStoryFrame>
  </main>
  <Toaster />
</QueryClientProvider>
