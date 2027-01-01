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

test("a hacked account posting everywhere is cleaned up completely, with one report and one DM", async () => {
  for (const scam of ["free nitro https://dlscord.gift/abc", "join my crypto casino, easy money!!"]) {
    const { world, alex, reports } = setUp();
    const copies = await Promise.all(
      ["general", "random", "memes", "help", "music"].map((channel) => world.say(alex, channel, scam)),
    );
    assert.deepEqual(
      copies.map((copy) => !!copy.deleted),
      Array(5).fill(true),
      `every copy of "${scam}" is deleted`,
    );
    assert.equal(reports().length, 1);
    assert.equal(world.messages.filter((m) => m.channelId === "dm-alex").length, 1);
  }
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

test("/events works when the calendar is full of long events", async () => {
  const { world, guildId, alex } = setUp();
  for (let i = 1; i <= 8; i++)
    addEvent(guildId, {
      title: `GBM #${i} ${"*".repeat(90)}`,
      starts_at: Date.now() + i * 86_400_000,
      location: "*".repeat(100),
      description: "*".repeat(500),
      link: `https://example.com/${"x".repeat(280)}`,
      created_by: "staff",
    });
  await world.command(alex, "general", "events");
  assert.match(text(world.latest("general")), /GBM \\?#1[^]*and more after that/);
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
