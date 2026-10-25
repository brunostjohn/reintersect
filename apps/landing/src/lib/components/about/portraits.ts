import type { ABOUT_COPY } from "$lib/copy/about";
import type { FramedPortrait } from "./types";
import jeff from "$lib/assets/backers/jeff-dean.jpg?w=200;320;400&enhanced";
import jeffStandin from "$lib/assets/backers/jeff-dean-dither.png?w=313&format=webp;png&lossless=true&enhanced";
import leah from "$lib/assets/backers/leah-culver.jpg?w=200;320;400&enhanced";
import leahStandin from "$lib/assets/backers/leah-culver-dither.png?w=313&format=webp;png&lossless=true&enhanced";
import bruno from "$lib/assets/bruno.jpeg?w=200;320;480;640;800&enhanced";
import brunoStandin from "$lib/assets/bruno-dither.png?w=313&format=webp;png&lossless=true&enhanced";
import fabia from "$lib/assets/fabia.jpeg?w=200;320;480;640;800&enhanced";
import fabiaStandin from "$lib/assets/fabia-dither.png?w=313&format=webp;png&lossless=true&enhanced";
import austin from "$lib/assets/powers.jpeg?w=200;320;480;640;800&enhanced";
import austinStandin from "$lib/assets/powers-dither.png?w=313&format=webp;png&lossless=true&enhanced";

export const ABOUT_PORTRAITS = {
  fabia: { picture: fabia, standin: fabiaStandin, cropTop: 0 },
  bruno: { picture: bruno, standin: brunoStandin, cropTop: 0 },
  austin: { picture: austin, standin: austinStandin, cropTop: 0 },
} satisfies Record<(typeof ABOUT_COPY.people)[number]["id"], FramedPortrait>;

export const BACKER_PORTRAITS = {
  jeff: { picture: jeff, standin: jeffStandin, cropTop: 0 },
  leah: { picture: leah, standin: leahStandin, cropTop: 0 },
} satisfies Record<(typeof ABOUT_COPY.backerPeople)[number]["id"], FramedPortrait>;
