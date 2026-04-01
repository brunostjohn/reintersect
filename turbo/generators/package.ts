import type { PlopTypes } from "@turbo/gen";

export default function generator(plop: PlopTypes.NodePlopAPI): void {
  plop.setGenerator("Package", {
    description: "Create a new package pre-set up with our basic dependencies",
    prompts: [
      {
        type: "input",
        name: "name",
        message: "What should this package be called?",
      },
    ],
    actions: [],
  });
}
