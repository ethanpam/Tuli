// End-to-end: members chatting with Tuli, with Gemini's side played by a fake.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { chatsSettled } from "../src/features/chat/index.js";
import { DEFAULT_PERSONALITY } from "../src/features/chat/persona.js";
import { getBalance } from "../src/features/economy/store.js";
import { addEvent } from "../src/features/events/store.js";
import { features } from "../src/features/index.js";
import { getSetting, setSetting } from "../src/settings.js";
import { fakeGemini } from "./support/fake-gemini.js";
import { World, type Person } from "./support/fake-discord.js";

const person = (id: string, name: string, extra: Partial<Person> = {}): Person => ({
  id,
  name,
  color: "#fff",
  avatar: "",
  ...extra,
});

let guildCount = 0;
beforeEach(() => void (process.env.GEMINI_API_KEY = "test-key"));
afterEach(() => void delete process.env.GEMINI_API_KEY);

/** A fresh server (each test gets its own, since cooldowns and settings are per server). */
function setUp() {
  const world = new World(person("tuli", "Tuli", { bot: true }), "ASU Discord", features);
  const guildId = world.guild.id + ++guildCount;
  world.guild.id = guildId;
  const alex = world.addPerson(person("alex", "Alex"));
  const sam = world.addPerson(person("sam", "Sam"));
  const staff = world.addPerson(person("staff", "Jordan", { staff: true }));
  world.addChannel({ id: "general", name: "general" });
  world.addChannel({ id: "chat", name: "chat-with-tuli" });
  setSetting(guildId, "aiEnabled", true);
  return { world, guildId, alex, sam, staff };
}

async function say(world: World, ...args: Parameters<World["say"]>) {
  const message = await world.say(...args);
  await chatsSettled();
  return message;
}

const tuliReplies = (world: World, channel = "general") =>
  world.messages.filter((m) => m.channelId === channel && m.author.id === "tuli").map((m) => m.content);

test("mention Tuli with a question and it answers in character, knowing about the server", async () => {
  const { world, guildId, alex } = setUp();
  setSetting(guildId, "aiAbout", "ASU is the Asian Student Union at Iowa State.");
  addEvent(guildId, {
    title: "GBM #3",
    starts_at: Date.now() + 86_400_000,
    location: "MU Great Hall",
    description: "",
    link: "",
    created_by: "staff",
  });
  const gemini = fakeGemini([{ text: "Tuli: omg hi alex! next GBM is tomorrow in the MU 🐰" }]);
  try {
    await say(world, alex, "general", "<@tuli> when's the next gbm?");
    assert.deepEqual(
      tuliReplies(world),
      ["omg hi alex! next GBM is tomorrow in the MU 🐰"],
      "no 'Tuli:' prefix, no greeting too",
    );

    const request = gemini.requests[0]!;
    const system = request.systemInstruction.parts[0]!.text;
    assert.match(system, /ASU is the Asian Student Union at Iowa State/);
    assert.match(system, /GBM #3 · .* · MU Great Hall/);
    assert.match(system, /You're talking to|Who you're talking to\nAlex/);
    assert.match(system, /be honest: you're Tuli, the server's bot/);
    assert.deepEqual(request.contents, [{ role: "user", parts: [{ text: "Alex: when's the next gbm?" }] }]);
  } finally {
    gemini.restore();
  }
});

test("replying to Tuli keeps the conversation going, with what was said before", async (t) => {
  const { world, alex } = setUp();
  const gemini = fakeGemini([{ text: "seasons, no contest" }], [{ text: "the waffles, obviously" }]);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    await say(world, alex, "general", "<@tuli> best dining hall?");
    const tuliMessage = world.latest("general", (m) => m.author.id === "tuli");
    t.mock.timers.tick(10_000); // past the cooldown
    await say(world, alex, "general", "why?", { replyTo: tuliMessage });
    assert.deepEqual(gemini.requests[1]?.contents, [
      { role: "user", parts: [{ text: "Alex: best dining hall?" }] },
      { role: "model", parts: [{ text: "seasons, no contest" }] },
      { role: "user", parts: [{ text: "Alex: why?" }] },
    ]);
    assert.equal(tuliReplies(world).at(-1), "the waffles, obviously");
  } finally {
    gemini.restore();
  }
});

/** Just who said what, as Gemini was sent it. */
const sent = (request: { contents: { role: string; parts: { text?: string }[] }[] } | undefined) =>
  request?.contents.flatMap((turn) => turn.parts.map((part) => `${turn.role}: ${part.text}`));

test("she remembers the conversation, even when nobody uses Discord's Reply button", async (t) => {
  const { world, alex, sam } = setUp();
  const gemini = fakeGemini([{ text: "seasons, no contest" }], [{ text: "the waffles!!" }], [{ text: "sam!! hi" }]);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    await say(world, alex, "general", "<@tuli> best dining hall?");
    t.mock.timers.tick(60_000);
    await say(world, alex, "general", "<@tuli> why though");
    assert.deepEqual(sent(gemini.requests[1]), [
      "user: Alex: best dining hall?",
      "model: seasons, no contest",
      "user: Alex: why though",
    ]);
    t.mock.timers.tick(60_000);
    await say(world, sam, "general", "<@tuli> is alex right");
    assert.deepEqual(sent(gemini.requests[2])?.slice(-3), [
      "user: Alex: why though",
      "model: the waffles!!",
      "user: Sam: is alex right",
    ]);
  } finally {
    gemini.restore();
  }
});

test("what people say to each other never goes to Google, and neither do her posts", async (t) => {
  const { world, alex, sam } = setUp();
  const gemini = fakeGemini([{ text: "hi!!" }]);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    await say(world, sam, "general", "alex don't tell anyone but I failed chem");
    const post = world.post("general", world.tuli, { embeds: [{ title: "Question of the Day #1" }] });
    await say(world, sam, "general", "my answer is pizza", { replyTo: post });
    await say(world, sam, "chat", "<@tuli> a question in another channel");
    t.mock.timers.tick(60_000);
    await say(world, alex, "general", "<@tuli> hello!");
    assert.deepEqual(sent(gemini.requests.at(-1)), ["user: Alex: hello!"]);
  } finally {
    gemini.restore();
  }
});

test("an old conversation is over, unless someone replies to it", async (t) => {
  const { world, alex } = setUp();
  const gemini = fakeGemini([{ text: "it's at 6!" }], [{ text: "good morning!!" }], [{ text: "yep, 6" }]);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    await say(world, alex, "general", "<@tuli> when's dinner?");
    const answer = world.latest("general", (m) => m.author.id === "tuli");
    t.mock.timers.tick(12 * 3_600_000);
    await say(world, alex, "general", "<@tuli> morning");
    assert.deepEqual(sent(gemini.requests[1]), ["user: Alex: morning"]);
    t.mock.timers.tick(60_000);
    await say(world, alex, "general", "is it still at 6?", { replyTo: answer });
    assert.deepEqual(
      sent(gemini.requests[2]),
      [
        "user: Alex: when's dinner?",
        "model: it's at 6!",
        "user: Alex: morning",
        "model: good morning!!",
        "user: Alex: is it still at 6?",
      ],
      "what they replied to comes back, in the order it happened",
    );
  } finally {
    gemini.restore();
  }
});

test("she only looks back so far in a long chat", async (t) => {
  const { world, alex } = setUp();
  const gemini = fakeGemini([{ text: "ok" }]);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    for (let i = 1; i <= 30; i++) {
      await say(world, alex, "general", `<@tuli> message ${i}`);
      t.mock.timers.tick(10_000);
    }
    const lines = sent(gemini.requests.at(-1)) ?? [];
    assert.equal(lines.at(-1), "user: Alex: message 30");
    assert.equal(lines.filter((line) => /message \d/.test(line)).length, 11, "her 10 latest answers, and this one");
  } finally {
    gemini.restore();
  }
});

test("if Discord won't show her the channel's history, she still answers", async () => {
  const { world, alex } = setUp();
  const channel = world.channel.bind(world);
  world.channel = (id) => ({
    ...channel(id),
    messages: { ...channel(id).messages, fetch: () => Promise.reject(new Error("Missing Access")) },
  });
  const gemini = fakeGemini([{ text: "hi!!" }]);
  try {
    await say(world, alex, "general", "<@tuli> hello!");
    assert.deepEqual(tuliReplies(world), ["hi!!"]);
  } finally {
    gemini.restore();
  }
});

test("she can say which channel is for what, but only the ones that person can see", async () => {
  const { world, alex } = setUp();
  world.addChannel({ id: "intros", name: "introductions", topic: "Say hi and tell us about you" });
  world.addChannel({ id: "officers", name: "officers", topic: "Secret plans", staffOnly: true });
  const gemini = fakeGemini(
    [{ functionCall: { name: "server_channels", args: {} } }],
    [{ text: "over in <#intros>!" }],
  );
  try {
    await say(world, alex, "general", "<@tuli> where do I introduce myself?");
    const result = JSON.stringify(gemini.requests[1]?.contents.at(-1)?.parts[0]?.functionResponse?.response);
    assert.match(result, /<#intros>.*introductions.*Say hi and tell us about you/);
    assert.doesNotMatch(result, /officers|Secret/);
  } finally {
    gemini.restore();
  }
});

test("she doesn't repeat her little habits: an *action* or uwu rests for two replies", async (t) => {
  const { world, alex } = setUp();
  const replies = ["*binkies* hi!!", "**so** good uwu", "yep", "ok", "sure"];
  const gemini = fakeGemini(...replies.map((text) => [{ text }]));
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    for (const text of ["hi", "mochi?", "really?", "ok", "bye"]) {
      await say(world, alex, "general", `<@tuli> ${text}`);
      t.mock.timers.tick(10_000);
    }
    assert.deepEqual(
      gemini.requests.map((request) => request.contents.at(-1)?.parts[1]?.text),
      [
        undefined,
        "(No *actions* this time, unless they ask for one.)",
        "(No *actions* and no uwu this time, unless they ask for one.)",
        "(No uwu this time, unless they ask for one. You've already done *binkies*.)",
        "(You've already done *binkies*.)",
      ],
    );
  } finally {
    gemini.restore();
  }
});

test("her default personality fits in the form staff edit it in", async () => {
  const { world, staff } = setUp();
  await world.command(staff, "general", "admin ai personality");
  assert.ok(JSON.stringify(world.modals.at(-1)).includes(JSON.stringify(DEFAULT_PERSONALITY).slice(1, -1)));
  assert.ok(DEFAULT_PERSONALITY.length <= 3_800, `${DEFAULT_PERSONALITY.length} of Discord's 4,000 characters`);
});

test("Tuli uses its tools to do things for the person talking", async () => {
  const { world, guildId, alex } = setUp();
  const gemini = fakeGemini(
    [{ functionCall: { name: "claim_daily_points", args: {} } }],
    [{ text: "done! +50 for you" }],
  );
  try {
    await say(world, alex, "general", "<@tuli> can you claim my daily for me?");
    assert.equal(getBalance(guildId, "alex"), 50, "the daily reward really was claimed, for Alex");
    const result = gemini.requests[1]?.contents.at(-1)?.parts[0]?.functionResponse?.response;
    assert.equal(result?.claimed, true);
    assert.equal(tuliReplies(world).at(-1), "done! +50 for you");
  } finally {
    gemini.restore();
  }
});

test("a bare mention still gets a hello, and replies to Tuli's posts aren't chat", async () => {
  const { world, alex } = setUp();
  const gemini = fakeGemini([{ text: "should not be used" }]);
  try {
    await say(world, alex, "general", "<@tuli>");
    assert.match(tuliReplies(world)[0] ?? "", /Alex! 👋 ask me anything/);
    const post = world.post("general", world.tuli, { embeds: [{ title: "Question of the Day #1" }] });
    await say(world, alex, "general", "my answer is pizza", { replyTo: post });
    assert.equal(gemini.requests.length, 0);
    assert.equal(tuliReplies(world).length, 2, "just the hello and the post");
  } finally {
    gemini.restore();
  }
});

test("chat can be limited to one channel, and is off without a key or when disabled", async () => {
  const { world, guildId, alex } = setUp();
  const gemini = fakeGemini([{ text: "hey!" }]);
  try {
    setSetting(guildId, "aiChannelId", "chat");
    await say(world, alex, "general", "<@tuli> hi there");
    assert.match(tuliReplies(world)[0] ?? "", /come find me in <#chat>/);
    await say(world, alex, "chat", "<@tuli> hi there");
    assert.deepEqual(tuliReplies(world, "chat"), ["hey!"]);

    setSetting(guildId, "aiEnabled", false);
    await say(world, alex, "chat", "<@tuli> you there?");
    assert.match(tuliReplies(world, "chat").at(-1) ?? "", /👋/, "just a greeting when chat is off");
    assert.equal(gemini.requests.length, 1);
  } finally {
    gemini.restore();
  }
});

test("people can't flood Tuli: a quick second message gets a ⏳ instead", async () => {
  const { world, alex, sam } = setUp();
  const gemini = fakeGemini([{ text: "hi" }]);
  try {
    await say(world, alex, "general", "<@tuli> one");
    const second = await say(world, alex, "general", "<@tuli> two");
    assert.deepEqual(second.reactions, ["⏳"]);
    await say(world, sam, "general", "<@tuli> three");
    assert.equal(gemini.requests.length, 2, "the cooldown is per person");
  } finally {
    gemini.restore();
  }
});

test("when Gemini is busy, Tuli says so like a person instead of erroring", async () => {
  const { world, alex } = setUp();
  const gemini = fakeGemini({ status: 429, message: "Resource exhausted" });
  const logError = console.error;
  console.error = () => {};
  try {
    await say(world, alex, "general", "<@tuli> hello?");
    assert.match(tuliReplies(world)[0] ?? "", /too many people are talking to me/);
  } finally {
    console.error = logError;
    gemini.restore();
  }
});

test("when Google retires the model, members get a friendly answer and staff are told why", async () => {
  const { world, guildId, alex } = setUp();
  world.addChannel({ id: "officers", name: "officers" });
  setSetting(guildId, "logChannelId", "officers");
  const gemini = fakeGemini({ status: 404, message: "models/gemini-old is not found" });
  const logError = console.error;
  console.error = () => {};
  try {
    await say(world, alex, "general", "<@tuli> hello?");
    assert.match(tuliReplies(world)[0] ?? "", /officer to check my settings/);
    assert.match(world.latest("officers").embeds[0]?.description ?? "", /GEMINI_MODEL/);
  } finally {
    console.error = logError;
    gemini.restore();
  }
});

test("/admin ai test fits in one message, however long the question and answer are", async () => {
  const { world, staff } = setUp();
  const gemini = fakeGemini([{ text: "word ".repeat(600) }]);
  try {
    await world.command(staff, "general", "admin ai test", { message: "x".repeat(1000) });
    const content = tuliReplies(world)[0] ?? "";
    assert.ok(content.includes("word word") && content.length <= 2000, `${content.length} characters`);
  } finally {
    gemini.restore();
  }
});

test("staff set what Tuli knows and its personality with pop-up forms", async () => {
  const { world, guildId, alex, staff } = setUp();
  await world.command(staff, "general", "admin ai about");
  assert.equal((world.modals.at(-1) as { custom_id: string }).custom_id, "ai-about");
  await world.submitModal(staff, "general", "ai-about", { text: "  ASU meets every other Thursday.  " });
  assert.equal(getSetting(guildId, "aiAbout"), "ASU meets every other Thursday.");

  await world.submitModal(staff, "general", "ai-personality", { text: "You're a grumpy bunny." });
  assert.equal(getSetting(guildId, "aiPersonality"), "You're a grumpy bunny.");
  await world.submitModal(staff, "general", "ai-personality", { text: "" });
  assert.equal(getSetting(guildId, "aiPersonality"), undefined, "an empty form goes back to the default");

  await world.submitModal(alex, "general", "ai-about", { text: "hacked" });
  assert.match(
    world.latest("general").embeds[0]?.description ?? "",
    /Only staff/,
    "others are told why it didn't save",
  );
  assert.equal(getSetting(guildId, "aiAbout"), "ASU meets every other Thursday.");
});
