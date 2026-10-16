import { createReintersectApp } from "@reintersect/sdk/app";
import { poll } from "@reintersect/sdk/recipes";

export const LunchPoll = poll({
  type: "lunch-poll",
  title: "Lunch poll",
  choices: ["pizza", "sushi", "salad"],
  choiceLabels: {
    pizza: "Pizza",
    sushi: "Sushi",
    salad: { label: "Salad", description: "The light one" },
  },
  anonymous: true,
});

export const app = createReintersectApp({ name: "Lunch" }).addBlock(LunchPoll);

export const fridayLunch = LunchPoll.insert({
  question: "Where do we eat on Friday?",
  closesAt: "2026-10-09T11:00:00Z",
});
