import { casesFor, channel } from "#evals/chatImport/replyChains/cases/build";

const hello = casesFor("greetings", channel("welcome", "Community"));

const pasta = casesFor("copypasta", channel("off-topic", "Hangout"));

const trash = casesFor("trashTalk", channel("gaming", "Games"));

const quip = casesFor("quip", channel("general", "Hangout"));

export const SOCIAL_CASES = [
  hello("hello-01", false, [
    [0, "good morning everyone"],
    [1, "morning!"],
    [2, "gm ☀️"],
  ]),
  hello("hello-02", false, [
    [0, "hi all, new here"],
    [1, "welcome!"],
    [2, "welcome 👋"],
  ]),
  hello("hello-03", false, [
    [0, "gn chat"],
    [1, "night!"],
    [2, "sleep well"],
  ]),
  hello("hello-04", false, [
    [0, "hey hey"],
    [1, "heyy"],
  ]),
  hello("hello-05", false, [
    [0, "back from vacation 🏖️"],
    [1, "welcome back!"],
    [2, "wb"],
  ]),
  hello("hello-06", false, [
    [0, "happy friday folks"],
    [1, "happy friday!"],
    [0, "🍕"],
  ]),
  hello("hello-07", false, [
    [0, "yo"],
    [1, "yo"],
    [2, "sup"],
  ]),
  hello("hello-08", false, [
    [0, "hello from Lisbon 👋"],
    [1, "hello Lisbon!"],
  ]),
  hello("hello-09", false, [
    [0, "happy new year everyone 🎆"],
    [1, "happy new year!!"],
    [2, "hny 🥂"],
  ]),
  pasta("pasta-01", false, [
    [0, "It's free real estate"],
    [1, "It's free real estate"],
    [2, "It's free real estate"],
  ]),
  pasta("pasta-02", false, [
    [0, "I'm not saying it was aliens, but it was aliens"],
    [1, "I'm not saying it was aliens, but it was aliens"],
  ]),
  pasta("pasta-03", false, [
    [0, "copy this if you love your team 💙💙💙 copy this if you love your team 💙💙💙"],
    [1, "copy this if you love your team 💙💙💙 copy this if you love your team 💙💙💙"],
  ]),
  pasta("pasta-04", false, [
    [0, "one does not simply deploy on friday"],
    [1, "one does not simply deploy on friday"],
    [2, "one does not simply"],
  ]),
  pasta("pasta-05", false, [
    [0, "this message was brought to you by the snack drawer"],
    [1, "this message was brought to you by the snack drawer"],
  ]),
  pasta("pasta-06", false, [
    [0, "F"],
    [1, "F"],
    [2, "F"],
  ]),
  pasta("pasta-07", false, [
    [0, "the floor is lava"],
    [1, "the floor is lava"],
    [2, "*jumps on chair*"],
  ]),
  trash("trash-01", false, [
    [0, "gg ez"],
    [1, "you got carried and you know it"],
    [0, "skill issue"],
    [1, "rematch, now"],
  ]),
  trash("trash-02", false, [
    [0, "you're so bad at this lol"],
    [1, "I was lagging"],
    [2, "the lag excuse again 😂"],
  ]),
  trash("trash-03", false, [
    [0, "touch grass"],
    [1, "you first"],
    [0, "I'm literally outside"],
  ]),
  trash("trash-04", false, [
    [0, "imagine missing that shot"],
    [1, "imagine dying to the tutorial boss"],
    [0, "that was one time"],
  ]),
  trash("trash-05", false, [
    [0, "bronze player detected"],
    [1, "says the silver"],
    [2, "both of you are hardstuck lol"],
  ]),
  trash("trash-06", false, [
    [0, "noob"],
    [1, "pro*"],
    [0, "sure buddy"],
  ]),
  trash("trash-07", false, [
    [0, "ratio"],
    [1, "ratio + L"],
    [2, "L"],
  ]),
  trash("trash-08", false, [
    [0, "get good"],
    [1, "I'm trying 😭"],
  ]),
  trash("trash-09", false, [
    [0, "uninstall"],
    [1, "never"],
    [0, "then git gud"],
  ]),
  quip("quip-01", false, [
    [0, "my code compiles, time to update my linkedin"],
    [1, "lol", 0],
    [2, "😂", 0],
    [3, "hired", 0],
  ]),
  quip("quip-02", false, [
    [0, "the real bug was the friends we made along the way"],
    [1, "beautiful"],
    [2, "🥲", 0],
    [3, "poetry", 0],
  ]),
  quip("quip-03", false, [
    [0, "I don't always test my code, but when I do, I do it in production"],
    [1, "lmao", 0],
    [2, "the legend", 0],
    [3, "😭", 0],
  ]),
  quip("quip-04", false, [
    [0, "standup could have been an email"],
    [1, "everything could be an email", 0],
    [2, "this message could have been an email", 0],
  ]),
  quip("quip-05", false, [
    [0, "naming things is hard, so I called it thing2"],
    [1, "thing2 is a great name", 0],
    [2, "can't wait for thing3", 0],
  ]),
  quip("quip-06", false, [
    [0, "my plants are thriving more than my side projects"],
    [1, "same 🌱", 0],
    [2, "relatable", 0],
  ]),
  quip("quip-07", false, [
    [0, "I came for the free stickers and stayed for the free stickers"],
    [1, "honest", 0],
    [2, "😂", 0],
  ]),
  quip("quip-08", false, [
    [0, "keyboard so loud my neighbours think I'm typing in morse code"],
    [1, "lol", 0],
    [2, "clack clack", 0],
    [3, "😆", 0],
  ]),
];
