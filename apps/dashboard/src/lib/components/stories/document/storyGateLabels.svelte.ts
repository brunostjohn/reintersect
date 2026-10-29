import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryGateLabel, StoryGatePerson } from "@reintersect/tiptap-svelte";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { ParsedStoryGate, parseStoryGate } from "@reintersect/effect/schema";
import { fromZeroQuery } from "@reintersect/tiptap-svelte/adapters";
import { queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroQuery } from "$lib/components/zero";
import { wrapApollo } from "$lib/utils";

export const STORY_GATE_LABEL_PEOPLE = 8;

interface StoryPersonUser {
  readonly name?: string | null;
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly image?: string | null;
}

interface StoryPersonSource {
  readonly id: string;
  readonly user?: StoryPersonUser | null;
}

export const storyGatePerson = ({ id, user }: StoryPersonSource) => ({
  id,
  name: userDisplayName(user),
  imageUrl: wrapApollo(user?.image) ?? null,
});

export const storyFirstName = (user: StoryPersonUser | null | undefined) =>
  pipe(
    Option.fromNullable(user?.firstName?.trim()),
    Option.filter((name) => name.length > 0),
    Option.getOrElse(() => userDisplayName(user)),
  );

const people = (sources: ReadonlyArray<StoryPersonSource | null | undefined>) =>
  pipe(
    Array.filterMap(sources, Option.fromNullable),
    Array.dedupeWith((a, b) => a.id === b.id),
    Array.map(storyGatePerson),
  );

interface LabelledOptions {
  readonly kind: StoryGateLabel["kind"];
  readonly label: string;
  readonly members: ReadonlyArray<StoryGatePerson>;
}

const labelled = ({ kind, label, members }: LabelledOptions) => ({
  kind,
  label,
  people: members,
  peopleCount: members.length,
});

export const useStoryGateLabel = (gate: () => StoryGate) => {
  const auth = useAuthContext();

  const parsed = $derived(parseStoryGate(gate()));
  const circleId = $derived(ParsedStoryGate.$is("Circle")(parsed) ? parsed.teamId : undefined);
  const chatId = $derived(
    ParsedStoryGate.$is("AgentChat")(parsed) ? parsed.agentConversationId : undefined,
  );
  const partnerId = $derived(
    ParsedStoryGate.$is("Pair")(parsed)
      ? Option.getOrUndefined(
          Array.findFirst([parsed.memberAId, parsed.memberBId], (id) => id !== auth.memberId),
        )
      : undefined,
  );
  const withViewer = $derived(
    ParsedStoryGate.$is("Pair")(parsed) || ParsedStoryGate.$is("Member")(parsed),
  );

  const circle = useZeroQuery(() =>
    circleId === undefined ? undefined : queries.circles.byId({ circleId }),
  );
  const members = useZeroQuery(() => {
    const slug = circle.current?.slug;

    return slug === undefined
      ? undefined
      : queries.circles.memberPage({
          circleSlug: slug,
          limit: STORY_GATE_LABEL_PEOPLE,
          dir: "forward",
          start: null,
        });
  });
  const chat = useZeroQuery(() =>
    chatId === undefined ? undefined : queries.ai.chatCard({ id: chatId }),
  );
  const partner = useZeroQuery(() =>
    partnerId === undefined ? undefined : queries.people.person({ memberId: partnerId }),
  );
  const viewer = useZeroQuery(() =>
    withViewer ? queries.people.person({ memberId: auth.memberId }) : undefined,
  );

  const source = $derived(
    ParsedStoryGate.$match(parsed, {
      Circle: () => circle,
      Pair: () => partner,
      AgentChat: () => chat,
      Member: () => viewer,
    }),
  );
  const label = $derived(
    ParsedStoryGate.$match(parsed, {
      Circle: () =>
        Option.map(Option.fromNullable(circle.current), (team) =>
          labelled({
            kind: "circle",
            label: team.name,
            members: people(Array.map(members.current ?? [], ({ member }) => member)),
          }),
        ),
      Pair: () =>
        Option.map(Option.fromNullable(partner.current), (person) =>
          labelled({
            kind: "pair",
            label: storyFirstName(person.user),
            members: people([viewer.current, person]),
          }),
        ),
      AgentChat: () =>
        Option.map(Option.fromNullable(chat.current), (conversation) =>
          labelled({
            kind: "agentChat",
            label: conversation.title ?? "",
            members: people([
              conversation.member,
              ...Array.map(conversation.participants, ({ member }) => member),
            ]),
          }),
        ),
      Member: () =>
        Option.map(Option.fromNullable(viewer.current), (person) =>
          labelled({
            kind: "member",
            label: storyFirstName(person.user),
            members: people([person]),
          }),
        ),
    }),
  );

  return fromZeroQuery({
    get current() {
      return Option.getOrUndefined(label);
    },
    get details() {
      return source.details;
    },
    get stale() {
      return source.stale;
    },
  });
};
