<script lang="ts">
  import type { RecapFaceSeed } from "./types";
  import { recapFace } from "./recapFaces";

  interface Props {
    faces: readonly RecapFaceSeed[];
  }

  const { faces }: Props = $props();
</script>

<svg aria-hidden="true" focusable="false" width="0" height="0" style="position: absolute">
  {#each faces as { id, seed, initials } (id)}
    {@const face = recapFace({ seed, initials })}
    <defs>
      <radialGradient id="{id}-glow" cx="50%" cy="50%" r="100%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.15" />
        <stop offset="60%" stop-color="#ffffff" stop-opacity="0" />
      </radialGradient>
      <filter id="{id}-soft" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation={face.soft} />
      </filter>
      <g id="{id}-plane" color="#000000">
        <face.Face
          x={face.faceX}
          y={face.faceY}
          width={face.faceWidth}
          height={face.faceHeight}
          weight={face.faceWeight}
        />
        {#if initials}
          <text
            x="50"
            y={face.textBaseline}
            text-anchor="middle"
            font-family="monospace"
            font-weight="bold"
            font-size={face.fontSize}
            fill="currentColor"
            stroke={face.textWeight ? "currentColor" : undefined}
            stroke-width={face.textWeight || undefined}
            stroke-linejoin="round"
          >
            {initials}
          </text>
        {/if}
      </g>
      {#each face.tiles as { clip }, index (index)}
        <clipPath id="{id}-tile-{index}">
          <rect x={clip.x} y={clip.y} width={clip.size} height={clip.size} />
        </clipPath>
      {/each}
    </defs>
    <symbol {id} viewBox="0 0 100 100">
      <rect width="100" height="100" fill={face.color} />
      <rect width="100" height="100" fill="url(#{id}-glow)" />
      <g filter="url(#{id}-soft)">
        {#each face.tiles as { transform }, index (index)}
          <g {transform} clip-path="url(#{id}-tile-{index})">
            <use href="#{id}-plane" />
          </g>
        {/each}
      </g>
    </symbol>
  {/each}
</svg>
