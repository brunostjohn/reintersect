import type { CopySegment } from "./types";

export const ABOUT_COPY: {
  title: string;
  description: string;
  shareImageAlt: string;
  heading: string;
  mission: readonly string[];
  teamHeading: string;
  people: readonly { id: "fabia" | "bruno" | "austin"; name: string; role: string; line: string }[];
  backersHeading: string;
  backerPeople: readonly { id: "jeff" | "leah"; name: string; line: string }[];
  place: string;
  contact: readonly CopySegment[];
} = {
  title: "About - Reintersect",
  description:
    "Reintersect is built in San Francisco by co-founders Fabia Becaus, Bruno St John, and Austin Powers, and backed by Jeff Dean and Leah Culver.",
  shareImageAlt:
    "Dithered portraits of Reintersect's co-founders, Fabia Becaus, Bruno St John, and Austin Powers, under the Reintersect wordmark.",
  heading: "About Reintersect",
  mission: [
    "A lot of people quietly believe work has become absurd. They dread opening Slack in the morning, spend whole days coordinating, and end them feeling like nothing real happened. AI was supposed to help. For most teams it has only made the noise faster.",
    "We want work to feel worth doing again. In Reintersect you spend your day talking with your colleagues instead of prompting agents and checking their output. The agents work in the background. They structure your conversations, find what you need, and do the follow-up, so the people you build with can get back to building.",
  ],
  teamHeading: "Team",
  people: [
    {
      id: "fabia",
      name: "Fabia Becaus",
      role: "Co-founder",
      line: "Led $30M of ARR at a 30-person company doing $120M a year, using a communication protocol she invented. Runs sales and onboards every new team.",
    },
    {
      id: "bruno",
      name: "Bruno St John",
      role: "Co-founder",
      line: "Second-time founder and former infrastructure engineer at Stripe. Has built products used by more than a million people a month. Builds the platform, the models, and the agents.",
    },
    {
      id: "austin",
      name: "Austin Powers",
      role: "Co-founder",
      line: "Took SignalRGB from MVP to more than 4 million registered users. Keeps Reintersect fast and reliable.",
    },
  ],
  backersHeading: "Backed by",
  backerPeople: [
    {
      id: "jeff",
      name: "Jeff Dean",
      line: "Former Chief Scientist at Google. Co-designed MapReduce, Bigtable, and TensorFlow. Now co-founder of Discovery Loop, applying AI to research in chip design, biology, and materials.",
    },
    {
      id: "leah",
      name: "Leah Culver",
      line: "Co-wrote the OAuth 1.0 and oEmbed specs, co-founded Pownce, Convore, and Breaker, and worked on Twitter Spaces.",
    },
  ],
  place: "Based in San Francisco.",
  contact: [
    "Say hello at ",
    { text: "hello@reintersect.com", target: "email" },
    ", or ",
    { text: "talk to us", target: "talk" },
    ".",
  ],
};

export const ABOUT_PENDING_CONFIRMATION = [
  "people.fabia",
  "people.bruno",
  "people.austin",
  "backerPeople.jeff",
  "backerPeople.leah",
] as const;
