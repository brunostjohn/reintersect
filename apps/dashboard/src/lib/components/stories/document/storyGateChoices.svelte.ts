import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
} from "@reintersect/effect/schema";
import { fromZeroQuery } from "@reintersect/tiptap-svelte/adapters";
import { queries } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Array, Option, pipe, String } from "effect";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroQuery } from "$lib/components/zero";
import { storyFirstName, storyGatePerson } from "./storyGateLabels.svelte";

export const STORY_GATE_CHOICE_COUNT = 8;

const searchTerm = (raw: string) =>
  pipe(
    String.trim(raw).slice(0, SEARCH_TERM_MAX_LENGTH),
    Option.liftPredicate(String.isNonEmpty),
    Option.getOrUndefined,
  );

const matches = (name: string, term: string | undefined) =>
  term === undefined || name.toLowerCase().includes(term.toLowerCase());

export const useStoryGateChoices = (search: () => string) => {
  const auth = useAuthContext();

  const term = $derived(searchTerm(search()));

  const circles = useZeroQuery(() => queries.circles.myCircles());
  const everyone = useZeroQuery(() =>
    queries.people.everyonePage({
      search: term,
      limit: STORY_GATE_CHOICE_COUNT,
      dir: "forward",
      start: null,
    }),
  );
  const chats = useZeroQuery(() =>
    term === undefined
      ? undefined
      : queries.ai.searchConversations({ search: term, limit: STORY_GATE_CHOICE_COUNT }),
  );
  const viewer = useZeroQuery(() => queries.people.person({ memberId: auth.memberId }));

  const viewerPerson = $derived(Option.map(Option.fromNullable(viewer.current), storyGatePerson));
  const onlyYou = $derived(
    term === undefined
      ? Array.map(Option.toArray(viewerPerson), (person) => ({
          gate: memberStoryGate(auth.memberId),
          label: { kind: "member" as const, label: person.name, people: [person], peopleCount: 1 },
        }))
      : [],
  );
  const circleChoices = $derived(
    Array.filterMap(circles.current ?? [], ({ team }) =>
      team !== undefined && matches(team.name, term)
        ? Option.some({
            gate: circleStoryGate(team.id),
            label: { kind: "circle" as const, label: team.name, people: [], peopleCount: 0 },
          })
        : Option.none(),
    ),
  );
  const pairChoices = $derived(
    Array.map(everyone.current ?? [], (member) => {
      const partner = storyGatePerson(member);
      const pair = [...Option.toArray(viewerPerson), partner];

      return {
        gate: pairStoryGate(auth.memberId, member.id),
        label: {
          kind: "pair" as const,
          label: storyFirstName(member.user),
          people: pair,
          peopleCount: pair.length,
        },
      };
    }),
  );
  const chatChoices = $derived(
    Array.map(chats.current ?? [], (conversation) => ({
      gate: agentChatStoryGate(conversation.id),
      label: {
        kind: "agentChat" as const,
        label: conversation.title ?? "",
        people: Array.map(
          Option.toArray(Option.fromNullable(conversation.member)),
          storyGatePerson,
        ),
        peopleCount: 1,
      },
    })),
  );

  return fromZeroQuery({
    get current() {
      return Array.take(
        [...onlyYou, ...circleChoices, ...pairChoices, ...chatChoices],
        STORY_GATE_CHOICE_COUNT,
      );
    },
    get details() {
      return circles.details;
    },
    get stale() {
      return circles.stale;
    },
  });
};
