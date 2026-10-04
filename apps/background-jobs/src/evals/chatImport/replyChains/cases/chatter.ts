import { casesFor, channel } from "#evals/chatImport/replyChains/cases/build";

const banter = casesFor("banter", channel("general", "Hangout"));

const memes = casesFor("memes", channel("memes", "Hangout"));

const short = casesFor("shortReactions", channel("general", "Hangout"));

const reactions = casesFor("reactionChain", channel("general", "Hangout"));

export const CHATTER_CASES = [
  banter("banter-01", false, [
    [0, "who ate the last donut"],
    [1, "not me 👀"],
    [0, "the crumbs on your keyboard say otherwise"],
    [1, "framed"],
  ]),
  banter("banter-02", false, [
    [0, "monday again huh"],
    [1, "it keeps happening"],
    [2, "every week, unbelievable"],
  ]),
  banter("banter-03", false, [
    [0, "my cat just walked across the keyboard during the call"],
    [1, "best contribution to the meeting so far"],
    [0, "she's getting a promotion"],
  ]),
  banter("banter-04", false, [
    [0, "pineapple on pizza, yes or no"],
    [1, "yes and I will not be taking questions"],
    [2, "bold"],
    [1, "always"],
  ]),
  banter("banter-05", false, [
    [0, "it's so hot today"],
    [1, "my fan is working overtime"],
    [0, "same, considering working from the fridge"],
  ]),
  banter("banter-06", false, [
    [0, "coffee number four, send help"],
    [1, "rookie numbers"],
    [0, "😂"],
  ]),
  banter("banter-07", false, [
    [0, "the new office plant has a name now"],
    [1, "please tell me it's Fernando"],
    [0, "it's Fernando"],
    [2, "iconic"],
  ]),
  banter("banter-08", false, [
    [0, "just realised I've had my camera on the whole time"],
    [1, "we saw the sandwich"],
    [0, "no regrets"],
  ]),
  banter("banter-09", false, [
    [0, "friday feeling already"],
    [1, "it's tuesday"],
    [0, "let me have this"],
  ]),
  banter("banter-10", false, [
    [0, "ok who changed the playlist to sea shanties"],
    [1, "no idea what you mean 🎶"],
    [2, "honestly it slaps"],
  ]),
  memes("meme-01", false, [
    [0, "[image] me pushing to main on a friday", 0, 1],
    [1, "too real"],
    [2, "💀"],
  ]),
  memes("meme-02", false, [
    [0, "when the code works on the first try [image]", 0, 1],
    [1, "suspicious"],
    [0, "very suspicious"],
  ]),
  memes("meme-03", false, [
    [0, "this is fine dog but it's our sprint board"],
    [1, "lmao"],
    [2, "accurate"],
  ]),
  memes("meme-04", false, [
    [0, "[gif] dancing cat", 0, 1],
    [1, "my new spirit animal"],
  ]),
  memes("meme-05", false, [
    [0, "nobody: absolutely nobody: me at 2am: one more match"],
    [1, "every night"],
    [2, "the one more match lie"],
  ]),
  memes("meme-06", false, [
    [0, "[image] distracted boyfriend but it's me looking at a new side project", 0, 1],
    [1, "hahaha"],
    [0, "don't look at my github"],
  ]),
  memes("meme-07", false, [
    [0, "it's not a bug it's a feature"],
    [1, "classic"],
    [2, "put it on a shirt"],
  ]),
  memes("meme-08", false, [
    [0, "[sticker] party parrot", 0, 1],
    [1, "[sticker] party parrot", 0, 1],
    [2, "[sticker] party parrot", 0, 1],
  ]),
  memes("meme-09", false, [
    [0, "me explaining the bug vs the bug [image]", 0, 1],
    [1, "lol"],
  ]),
  short("short-01", false, [
    [0, "lol"],
    [1, "lol"],
  ]),
  short("short-02", false, [
    [0, "same"],
    [1, "same"],
    [2, "same tbh"],
  ]),
  short("short-03", false, [
    [0, "👍"],
    [1, "👍👍"],
  ]),
  short("short-04", false, [
    [0, "+1"],
    [1, "+1"],
    [2, "+1"],
  ]),
  short("short-05", false, [
    [0, "nice"],
    [1, "very nice"],
  ]),
  short("short-06", false, [
    [0, "😂😂😂"],
    [1, "🤣"],
  ]),
  short("short-07", false, [
    [0, "W"],
    [1, "huge W"],
  ]),
  short("short-08", false, [
    [0, "ok"],
    [1, "ok"],
  ]),
  short("short-09", false, [
    [0, "true"],
    [1, "so true"],
    [2, "real"],
  ]),
  short("short-10", false, [
    [0, "🔥"],
    [1, "🔥🔥"],
    [2, "🔥🔥🔥"],
  ]),
  reactions(
    "react-01",
    false,
    [
      [0, "we hit 10k members!"],
      [1, "🎉"],
      [2, "🎉🎉"],
      [3, "lets gooo"],
    ],
    { channel: channel("announcements-chat", "Hangout") },
  ),
  reactions("react-02", false, [
    [0, "new emoji just dropped"],
    [1, "love it"],
    [2, "😍"],
    [0, "🙌"],
  ]),
  reactions("react-03", false, [
    [0, "happy birthday Sam!"],
    [1, "happy birthday!! 🎂"],
    [2, "hbd 🎈"],
    [3, "🎂🎂"],
  ]),
  reactions("react-04", false, [
    [0, "server boost level 3 unlocked"],
    [1, "pog"],
    [2, "poggers"],
  ]),
  reactions("react-05", false, [
    [0, "congrats on the new job Priya"],
    [1, "congrats!!"],
    [2, "🥳"],
  ]),
  reactions("react-06", false, [
    [0, "the new logo is live"],
    [1, "clean"],
    [2, "so clean"],
    [3, "✨"],
  ]),
  reactions("react-07", false, [
    [0, "GG everyone, great match"],
    [1, "gg"],
    [2, "gg wp"],
  ]),
  reactions("react-08", false, [
    [0, "rip the old forum, gone but not forgotten"],
    [1, "🫡"],
    [2, "o7"],
  ]),
  reactions("react-09", false, [
    [0, "first snow of the year!"],
    [1, "❄️"],
    [2, "so pretty"],
  ]),
];
