<script lang="ts">
  // i18n-ignore-file: story names are sample user content.
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { PersonFaceSource } from "./types";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import PersonFace from "./PersonFace.svelte";

  interface Props {
    theme?: StoryTheme;
  }

  const { theme }: Props = $props();

  const MEMBER: PersonFaceSource = {
    personId: "person-fabia",
    memberId: "member-fabia",
    name: "Fabia Rossi",
    user: { name: "Fabia Rossi" },
  };

  const EXTERNAL: PersonFaceSource = {
    personId: "person-sam",
    memberId: null,
    name: "Sam Lee",
    user: null,
  };

  const VOICE: PersonFaceSource = { personId: null, memberId: null, name: null, user: null };

  const FACES = [
    { key: "member", person: MEMBER, number: undefined },
    { key: "external", person: EXTERNAL, number: undefined },
    { key: "voice", person: VOICE, number: 3 },
  ];
</script>

<PrimitiveStoryFrame {theme} width="narrow">
  <div class="flex flex-col gap-4 px-4">
    <ul class="flex items-center gap-3" data-person-face-size="small">
      {#each FACES as face (face.key)}
        <li>
          <PersonFace person={face.person} number={face.number} sizes="20px" class="size-5" />
        </li>
      {/each}
    </ul>
    <ul class="flex items-center gap-3" data-person-face-size="large">
      {#each FACES as face (face.key)}
        <li>
          <PersonFace person={face.person} number={face.number} sizes="40px" class="size-10" />
        </li>
      {/each}
    </ul>
  </div>
</PrimitiveStoryFrame>
