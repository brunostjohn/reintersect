<script module lang="ts">
  import type { Picture } from "@sveltejs/enhanced-img";
  import jeffDouble from "$lib/assets/backers/jeff-dean-avatar-56.png?format=png&enhanced";
  import jeffTriple from "$lib/assets/backers/jeff-dean-avatar-84.png?format=png&enhanced";
  import leahDouble from "$lib/assets/backers/leah-culver-avatar-56.png?format=png&enhanced";
  import leahTriple from "$lib/assets/backers/leah-culver-avatar-84.png?format=png&enhanced";
  import { CTA_COPY } from "$lib/copy/site";
  import { copyLinkHref } from "$lib/seo/segments";

  const NAMES = new Set<string>(CTA_COPY.backerNames);

  const PARTS = CTA_COPY.backers
    .split(new RegExp(`(${CTA_COPY.backerNames.join("|")})`))
    .filter(Boolean)
    .map((text) => ({ text, name: NAMES.has(text) }));

  const FACE_SIZE = 28;

  const densityLadder = (pictures: readonly Picture[]): Picture => ({
    sources: Object.fromEntries(
      Object.keys(pictures[0]?.sources ?? {}).map((format) => [
        format,
        pictures.map((picture) => picture.sources[format]).join(", "),
      ]),
    ),
    img: { src: pictures[0]?.img.src ?? "", w: FACE_SIZE, h: FACE_SIZE },
  });

  const FACES = [
    { id: "jeff", picture: densityLadder([jeffDouble, jeffTriple]) },
    { id: "leah", picture: densityLadder([leahDouble, leahTriple]) },
  ];
</script>

<script lang="ts">
  import "./cta.css";
</script>

<p class="cta-note cta-backers">
  <a href={copyLinkHref("about-backers")} class="cta-backers-link">
    <span class="cta-backer-faces" aria-hidden="true">
      {#each FACES as face (face.id)}
        <enhanced:img src={face.picture} sizes="{FACE_SIZE}px" alt="" decoding="async" />
      {/each}
    </span>
    <span class="cta-backers-text"
      >{#each PARTS as part, index (index)}
        {#if part.name}
          <span class="cta-backer-name">{part.text}</span>
        {:else}
          {part.text}
        {/if}
      {/each}</span
    >
  </a>
</p>
