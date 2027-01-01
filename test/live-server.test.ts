// End-to-end: things that happen in a busy server, like hacked accounts, double-clicks and
// staff changing things while people use them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { changePoints, getBalance } from "../src/features/economy/store.js";
import { addEvent } from "../src/features/events/store.js";
import { features } from "../src/features/index.js";
import { countPendingOrders, addItem, updateItem } from "../src/features/shop/store.js";
import { setSetting } from "../src/settings.js";
import { truncate } from "../src/ui.js";
import { World, type ChatMessage, type Person } from "./support/fake-discord.js";

const person = (id: string, extra: Partial<Person> = {}): Person => ({
  id,
  name: id,
  color: "#fff",
  avatar: "",
  ...extra,
});

let guildCount = 0;
function setUp() {
  const world = new World(person("tuli", { bot: true }), "Test", features);
  const guildId = (world.guild.id = `live-${++guildCount}`);
  const staff = world.addPerson(person("staff", { staff: true }));
  const alex = world.addPerson(person("alex"));
  for (const id of ["general", "random", "memes", "help", "music", "officers"]) world.addChannel({ id, name: id });
  setSetting(guildId, "logChannelId", "officers");
  const reports = () => world.messages.filter((m) => m.channelId === "officers");
  return { world, guildId, staff, alex, reports };
}

const text = (message: ChatMessage) =>
  message.embeds.map((e) => [e.description, ...(e.fields ?? []).map((f) => f.value)].join("\n")).join("\n");

const buttons = (message: ChatMessage) =>
  (message.components as { components: { label: string; custom_id: string }[] }[]).flatMap((row) => row.components);

async function clickButton(world: World, who: Person, message: ChatMessage, label: string) {
  const button = buttons(message).find((b) => b.label === label);
  assert.ok(button, `there's a ${label} button`);
  await world.click(who, message, button.custom_id);
}

const ONE_DAY = 24 * 60 * 60 * 1000;

test("a hacked account posting everywhere is cleaned up, with one report that names every channel and one DM", async () => {
  const channels = ["general", "random", "memes", "help", "music"];
  for (const scam of ["free nitro https://dlscord.gift/abc", "join my crypto casino, easy money!!"]) {
    for (const allAtOnce of [true, false]) {
      const { world, alex, reports } = setUp();
      const copies: ChatMessage[] = [];
      const post = async (channel: string) => void copies.push(await world.say(alex, channel, scam));
      if (allAtOnce) await Promise.all(channels.map(post));
      else for (const channel of channels) await post(channel);

      assert.ok(
        copies.every((copy) => copy.deleted),
        `every copy of "${scam}" is deleted`,
      );
      assert.equal(reports().length, 1);
      assert.equal(world.messages.filter((m) => m.channelId === "dm-alex").length, 1);
      const where = reports()[0]?.embeds[0]?.fields?.find((f) => f.name === "Where")?.value ?? "";
      assert.deepEqual(where.match(/<#\w+>/g)?.sort(), channels.map((id) => `<#${id}>`).sort());
      assert.match(where, /5 messages/);
    }
  }
});

test("staff see who was timed out, what they posted, where and why, and nobody is kicked until staff confirm it", async () => {
  const { world, staff, alex, reports } = setUp();
  await world.say(alex, "general", "free nitro https://dlscord.gift/abc");
  assert.deepEqual(world.timeouts, [{ id: "alex", ms: ONE_DAY }]);
  const [report] = reports();
  assert.ok(report, "staff got a report");
  for (const part of [
    "<@alex>",
    "free nitro https://dlscord.gift/abc",
    "<#general>",
    "fake Discord/Steam site (dlscord.gift)",
  ])
    assert.ok(text(report).includes(part), `the report has ${part}`);
  assert.deepEqual(
    buttons(report).map((button) => button.label),
    ["Kick", "Remove timeout", "Dismiss"],
  );

  await clickButton(world, alex, report, "Kick");
  assert.match(text(world.latest("officers")), /don't have permission/);
  await clickButton(world, staff, report, "Kick");
  assert.deepEqual(world.kicked, [], "pressing Kick only asks");
  await clickButton(world, staff, world.latest("officers"), "Yes, kick them");
  assert.deepEqual(world.kicked, ["alex"]);
  assert.match(text(report), /Kicked by <@staff>/);
  assert.equal(report.components.length, 0, "the buttons are gone");
});

test("staff can dismiss a case, which leaves the timeout, or remove the timeout", async () => {
  for (const [button, outcome, after] of [
    ["Dismiss", /Dismissed by <@staff>/, []],
    ["Remove timeout", /Timeout removed by <@staff>/, [{ id: "alex", ms: null }]],
  ] as const) {
    const { world, staff, alex, reports } = setUp();
    await world.say(alex, "general", "free nitro https://dlscord.gift/abc");
    const [report] = reports();
    assert.ok(report, "staff got a report");
    await clickButton(world, staff, report, button);
    assert.match(text(report), outcome);
    assert.equal(report.components.length, 0, "the buttons are gone");
    assert.deepEqual(world.timeouts, [{ id: "alex", ms: ONE_DAY }, ...after]);
    assert.deepEqual(world.kicked, []);
  }
});

test("once staff have handled a case, the person's next scam is a new one", async () => {
  const { world, staff, alex, reports } = setUp();
  await world.say(alex, "general", "free nitro https://dlscord.gift/abc");
  await clickButton(world, staff, reports()[0]!, "Remove timeout");
  await world.say(alex, "random", "free nitro https://dlscord.gift/abc");
  assert.equal(reports().length, 2);
  assert.deepEqual(
    world.timeouts.map(({ ms }) => ms),
    [ONE_DAY, null, ONE_DAY],
  );
});

test("if someone can't be kicked, staff are told why and the case stays open", async () => {
  const { world, staff, alex, reports } = setUp();
  await world.say(alex, "general", "free nitro https://dlscord.gift/abc");
  const [report] = reports();
  assert.ok(report, "staff got a report");
  world.guild.members.kick = async () => {
    throw new Error("Missing Permissions");
  };
  await clickButton(world, staff, report, "Kick");
  await clickButton(world, staff, world.latest("officers"), "Yes, kick them");
  assert.match(text(world.latest("officers")), /couldn't kick them.*Kick Members/);
  assert.doesNotMatch(text(report), /Kicked/);
  assert.equal(buttons(report).length, 3, "the buttons are still there");
});

test("staff can see the picture from a scam that's only a picture, even if Tuli can't attach files there", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const canAttach of [true, false]) {
    const { world, alex, reports } = setUp();
    // Like Discord, where a message's pictures are gone once it's deleted.
    t.mock.method(globalThis, "fetch", async (url: string) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      const gone = world.messages.some((m) => m.deleted && m.files?.some((file) => file.url === url));
      return gone ? new Response("Not found", { status: 404 }) : new Response("the picture");
    });
    const officers = world.guild.channels.cache.get("officers") as { send(payload: ChatMessage): Promise<unknown> };
    const { send } = officers;
    officers.send = async (payload) => {
      if (payload.files?.length && !canAttach) throw new Error("Missing Permissions");
      return send(payload);
    };
    const post = (channel: string) => {
      const url = `https://cdn.discordapp.com/${channel}/casino.png`;
      return world.say(alex, channel, "", {
        files: [{ name: "casino.png", url, size: 11, contentType: "image/png" }],
      });
    };
    await Promise.all(["general", "random", "memes", "help", "music"].map(post));
    const [report] = reports();
    assert.ok(report, "staff got a report");
    assert.match(text(report), /casino\.png/);
    assert.deepEqual(
      (report.files ?? []).map((file) => file.name),
      canAttach ? ["SPOILER_casino.png"] : [],
      "the picture is blurred",
    );
  }
});

test("a scam in more channels than a report can list is still reported", async () => {
  const { world, alex, reports } = setUp();
  const channels = Array.from({ length: 60 }, (_, i) => String(1_000_000_000_000_000_000n + BigInt(i)));
  for (const id of channels) world.addChannel({ id, name: id });
  await Promise.all(channels.map((id) => world.say(alex, id, "free nitro https://dlscord.gift/abc")));
  const [report] = reports();
  assert.ok(report, "staff got a report");
  assert.match(text(report), /and 20 more/);
  assert.match(text(report), /60 messages/);
});

test("a long suspicious post is still flagged, and staff can act on it", async () => {
  const { world, staff, alex, reports } = setUp();
  const post = await world.say(alex, "general", `Giving away my MacBook, DM me! ${"Perfect condition. ".repeat(100)}`);
  const [report] = reports();
  assert.ok(report, "staff got a report");
  await world.click(staff, report, `mod:punish:alex:general:${post.id}`);
  assert.ok(post.deleted);
  assert.match(text(report), /timed out for 1 day by <@staff>/);
  assert.equal(report.components.length, 0, "the buttons are gone");
});

test("if a timeout can't be removed, staff are told and can try again", async () => {
  const { world, staff, alex, reports } = setUp();
  await world.say(alex, "general", "free nitro https://dlscord.gift/abc");
  const [report] = reports();
  assert.ok(report, "staff got a report");
  world.guild.members.fetch = async () => null; // they left the server
  await world.click(staff, report, "mod:untimeout:alex");
  assert.match(text(world.latest("officers")), /wouldn't let Tuli remove the timeout/);
  assert.doesNotMatch(text(report), /Timeout removed/);
  assert.equal(report.components.length, 1, "the buttons are still there");
});

test("clicking Buy twice charges once", async () => {
  const { world, guildId, alex } = setUp();
  world.addRole({ id: "vip", name: "VIP", color: "#fff" });
  changePoints({ guildId, userId: "alex", amount: 500, reason: "Test" });
  const role = addItem(guildId, { name: "VIP", description: "", price: 100, roleId: "vip", stock: null });
  const hint = addItem(guildId, { name: "Hint", description: "", price: 10, roleId: null, stock: null });
  await world.command(alex, "general", "shop");
  const shop = world.latest("general");

  const doubleClick = (id: string) => Promise.all([world.click(alex, shop, id), world.click(alex, shop, id)]);
  await doubleClick(`shop-buy:${role.id}:0:100`);
  assert.equal(getBalance(guildId, "alex"), 400);
  await doubleClick(`shop-buy:${hint.id}:0:10`);
  assert.equal(countPendingOrders(guildId), 1);
  await world.click(alex, shop, `shop-buy:${hint.id}:0:10`);
  assert.equal(countPendingOrders(guildId), 2, "buying another one afterwards is fine");
});

test("people pay the price on the button, and are only told staff know when staff do", async () => {
  const { world, guildId, alex } = setUp();
  changePoints({ guildId, userId: "alex", amount: 500, reason: "Test" });
  const hint = addItem(guildId, { name: "Hint", description: "", price: 10, roleId: null, stock: null });
  await world.command(alex, "general", "shop");
  const shop = world.latest("general");
  updateItem(guildId, hint.id, { price: 400 });

  await world.click(alex, shop, `shop-buy:${hint.id}:0:10`);
  assert.equal(getBalance(guildId, "alex"), 500, "nothing was charged");
  assert.match(text(shop), /price just changed/);

  world.guild.channels.cache.delete("officers");
  await world.click(alex, shop, `shop-buy:${hint.id}:0:400`);
  assert.match(text(shop), /You bought.*\nLet a staff member know/);
});

test("/events shows the event that's on now, or the next one, in full before the others", async () => {
  const { world, guildId, alex } = setUp();
  const add = (title: string, hoursFromNow: number) =>
    addEvent(guildId, {
      title,
      starts_at: Date.now() + hoursFromNow * 3_600_000,
      location: `${title} room`,
      description: "",
      link: "",
      created_by: "staff",
    });
  const shown = async () => {
    await world.command(alex, "general", "events");
    return world.latest("general").embeds[0];
  };
  add("Boba social", 48);
  add("GBM", 24);
  const before = await shown();
  assert.equal(before?.title, "📅 Next event");
  assert.match(before?.description ?? "", /^### GBM\n[^]*GBM room[^]*After that[^]*Boba social/);

  add("Movie night", -1);
  const during = await shown();
  assert.equal(during?.title, "🟢 Happening now");
  assert.match(during?.description ?? "", /^### Movie night\n[^]*Movie night room[^]*After that[^]*GBM[^]*Boba social/);
  assert.doesNotMatch(during?.description ?? "", /GBM room/, "the others are short");
});

test("/events works when the calendar is full of long events", async () => {
  const { world, guildId, alex } = setUp();
  for (let i = 1; i <= 30; i++)
    addEvent(guildId, {
      title: `GBM #${i} ${"*".repeat(90)}`,
      starts_at: Date.now() + i * 86_400_000,
      location: "*".repeat(100),
      description: "*".repeat(500),
      link: `https://example.com/${"x".repeat(280)}`,
      created_by: "staff",
    });
  await world.command(alex, "general", "events");
  assert.match(text(world.latest("general")), /GBM \\?#1 [^]*GBM \\?#2 [^]*GBM \\?#11 [^]*and more after that/);
});

test("/points history works whatever people write in their reasons", async () => {
  const { world, guildId, alex } = setUp();
  for (let i = 0; i < 15; i++) changePoints({ guildId, userId: "alex", amount: 1, reason: "*".repeat(160) });
  await world.command(alex, "general", "points history");
  assert.match(text(world.latest("general")), /Balance: \*\*🪙 15/);
});

test("one person can't fill the staff channel with suggestions", async () => {
  const { world, alex, reports } = setUp();
  for (let i = 1; i <= 5; i++) await world.command(alex, "general", "question suggest", { question: `Idea ${i}?` });
  assert.equal(reports().length, 3);
  assert.match(text(world.latest("general")), /already have 3 suggestions waiting/);
});

test("the setup overview says when the staff channel is gone", async () => {
  const { world, staff } = setUp();
  world.guild.channels.cache.delete("officers");
  await world.command(staff, "general", "admin setup overview");
  const field = world.latest("general").embeds[0]?.fields?.find((f) => f.name.includes("Staff log"));
  assert.match(field?.value ?? "", /⚠️ Deleted/);
});

test("shortening text never leaves half an emoji", () => {
  assert.equal(truncate("abc🐰def", 5), "abc…");
  assert.equal(truncate("abc🐰def", 6), "abc🐰…");
});
