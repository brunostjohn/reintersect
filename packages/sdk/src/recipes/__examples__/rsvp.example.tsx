import { createReintersectApp } from "@reintersect/sdk/app";
import { rsvp } from "@reintersect/sdk/recipes";

export const TeamDinner = rsvp({
  type: "team-dinner",
  title: "Team dinner",
  labels: { declined: "Not this time" },
});

export const app = createReintersectApp({ name: "Events" }).addBlock(TeamDinner);

export const autumnDinner = TeamDinner.insert({
  title: "Autumn team dinner",
  startsAt: "2026-10-16T18:30:00Z",
  location: "The Winding Stair, Dublin",
  capacity: 24,
});
