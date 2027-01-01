import {
  ApplicationCommandType,
  ChannelType,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type Client,
  type GuildMember,
  type Message,
} from "discord.js";
import { getSetting, getTimezone, setSetting } from "../../settings.js";
import { sendStaffLog } from "../../staff-log.js";
import { friendlyDateTime, localDate } from "../../time.js";
import type { AdminGroup, Feature, ModalHandler } from "../../types.js";
import { Colors, embed, notice, replyNotice, truncate } from "../../ui.js";
import { upcomingEvents } from "../events/store.js";
import { commandSections } from "../help.js";
import { converse, GeminiError, geminiConfig, type Content, type GeminiConfig } from "./gemini.js";
import { buildSystemPrompt, DEFAULT_PERSONALITY } from "./persona.js";
import { createTools } from "./tools.js";

const COOLDOWN_MS = 5_000;
const DAILY_LIMIT = 400;
const REPLY_CHAIN = 10;
const MEMORY_MESSAGES = 20;
const MEMORY_MS = 6 * 60 * 60_000;
const MAX_REPLY = 1_900;
const KEY_URL = "https://aistudio.google.com/apikey";
const MODELS_URL = "https://ai.google.dev/gemini-api/docs/models";

// ─── When is someone talking to Tuli? ────────────────────────────────────────

function tuliRoleId(message: Message<true>): string | undefined {
  return message.guild.members.me?.roles.botRole?.id;
}

/**
 * Whether someone wrote @Tuli. @everyone doesn't count, and neither does replying to one of
 * Tuli's posts (which pings it too), so answering a question or cheering a level-up isn't chat.
 */
export function mentionsTuli(message: Message<true>): boolean {
  const options = { ignoreEveryone: true, ignoreRoles: true, ignoreRepliedUser: true };
  if (message.mentions.has(message.client.user, options)) return true;
  // Typing @Tuli can autocomplete to Tuli's auto-created role instead of the user.
  const roleId = tuliRoleId(message);
  return !!roleId && message.mentions.roles.has(roleId);
}

/** The message as plain text for the model: Tuli's mention removed, other mentions turned into names. */
export function readableText(message: Message<true>): string {
  const tuliId = message.client.user.id;
  const roleId = tuliRoleId(message);
  return message.content
    .replace(new RegExp(`^\\s*<@!?${tuliId}>|^\\s*<@&${roleId ?? "none"}>`, "g"), "")
    .replace(/<@!?(\d+)>/g, (_, id: string) =>
      id === tuliId
        ? "Tuli"
        : `@${message.mentions.members?.get(id)?.displayName ?? message.mentions.users.get(id)?.displayName ?? "someone"}`,
    )
    .replace(/<@&(\d+)>/g, (_, id: string) => `@${message.guild.roles.cache.get(id)?.name ?? "role"}`)
    .replace(/<#(\d+)>/g, (_, id: string) => `#${message.guild.channels.cache.get(id)?.name ?? "channel"}`)
    .trim()
    .slice(0, 1_500);
}

/** Whether chat will answer this message (a mention with something to say), so the greeting stays quiet. */
export function chatWillAnswer(message: Message<true>): boolean {
  return chatEnabled(message.guildId) && mentionsTuli(message) && (readableText(message) !== "" || !!message.reference);
}

/** A chat message from Tuli: plain text, unlike its posts with embeds and buttons (questions, level-ups...). */
function isChatMessage(message: Message, tuliId: string): boolean {
  return message.author.id === tuliId && message.embeds.length === 0 && message.components.length === 0;
}

/** The message someone replied to, if it's one of Tuli's chat messages. */
async function repliedChat(message: Message<true>): Promise<Message | null> {
  const tuliId = message.client.user.id;
  if (!message.reference?.messageId || message.mentions.repliedUser?.id !== tuliId) return null;
  const replied = await message.fetchReference().catch(() => null);
  return replied && isChatMessage(replied, tuliId) ? replied : null;
}

/**
 * The conversation so far: the replies that led to this message, however old, and the latest
 * chatting with Tuli in this channel. What people say to each other isn't Tuli's to remember.
 */
async function history(message: Message<true>): Promise<Content[]> {
  const tuliId = message.client.user.id;
  const remembered = new Map<string, Message<true>>();
  let current = message;
  while (remembered.size < REPLY_CHAIN && current.reference?.messageId) {
    const previous = await current.fetchReference().catch(() => null);
    if (!previous?.inGuild()) break;
    remembered.set(previous.id, previous);
    current = previous;
  }

  const nearby = await message.channel.messages.fetch({ before: message.id, limit: 100 }).catch(() => null);
  const isChat = (m?: Message<true>) => !!m && isChatMessage(m, tuliId);
  const chatting = nearby?.filter(
    (m) =>
      message.createdTimestamp - m.createdTimestamp < MEMORY_MS &&
      (isChat(m) || mentionsTuli(m) || isChat(nearby.get(m.reference?.messageId ?? ""))),
  );
  for (const m of chatting?.first(MEMORY_MESSAGES) ?? []) remembered.set(m.id, m);

  return [...remembered.values()]
    .sort((a, b) => Number(BigInt(a.id) - BigInt(b.id))) // newer messages have higher ids
    .flatMap((m): Content[] => {
      const fromTuli = m.author.id === tuliId;
      const text = fromTuli ? m.content : readableText(m);
      if (!text.trim()) return [];
      const name = m.member?.displayName ?? m.author.displayName;
      return [{ role: fromTuli ? "model" : "user", parts: [{ text: fromTuli ? text : `${name}: ${text}` }] }];
    });
}

/** Joins back-to-back turns from the same side, and makes sure the model sees a user turn first. */
export function tidyTurns(turns: Content[]): Content[] {
  const tidy: Content[] = [];
  for (const turn of turns) {
    const last = tidy.at(-1);
    if (last?.role === turn.role) last.parts.push(...turn.parts);
    else tidy.push({ role: turn.role, parts: [...turn.parts] });
  }
  if (tidy[0]?.role === "model") tidy.unshift({ role: "user", parts: [{ text: "(earlier in the conversation)" }] });
  return tidy;
}

// ─── Talking ─────────────────────────────────────────────────────────────────

/** The commands everyone can use, as clickable </command:id> lines for the model to point people to. */
function commandList(client: Client<true>): string[] {
  return [...client.application.commands.cache.values()]
    .filter((command) => command.type === ApplicationCommandType.ChatInput && !command.defaultMemberPermissions)
    .flatMap((command) => commandSections(command).flatMap((section) => section.lines));
}

export function systemPromptFor(member: GuildMember): string {
  const guildId = member.guild.id;
  const timezone = getTimezone(guildId);
  const events = upcomingEvents(guildId, 5).map((event) =>
    [event.title, friendlyDateTime(event.starts_at, timezone), event.location].filter(Boolean).join(" · "),
  );
  return buildSystemPrompt({
    serverName: member.guild.name,
    about: getSetting(guildId, "aiAbout") ?? "",
    personality: getSetting(guildId, "aiPersonality") ?? DEFAULT_PERSONALITY,
    now: `${new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "long", month: "long", day: "numeric" }).format(new Date())}, ${friendlyDateTime(Date.now(), timezone).split(" at ")[1]}`,
    timezone,
    events,
    commands: commandList(member.client),
    speaker: member.displayName,
  });
}

const ACTION = /(?<!\*)\*[^*\n]+\*(?!\*)/g;

/**
 * Small models can't count how often they do something, so this points out the *actions* and uwus
 * Tuli just used. It goes after the newest message, because that's what the model follows best.
 */
function avoidRepeating(turns: Content[]): Content[] {
  const replies = turns.filter((turn) => turn.role === "model").map((turn) => turn.parts[0]?.text ?? "");
  const lately = replies.slice(-2).join("\n");
  const rest = [lately.match(ACTION) && "*actions*", /\buwu\b/i.test(lately) && "uwu"].filter(Boolean);
  const done = lately.match(ACTION) ? [] : [...new Set(replies.join("\n").match(ACTION))];
  const notes = [
    rest.length && `No ${rest.join(" and no ")} this time, unless they ask for one.`,
    done.length && `You've already done ${done.join(", ")}.`,
  ].filter(Boolean);
  return notes.length ? [{ role: "user", parts: [{ text: `(${notes.join(" ")})` }] }] : [];
}

/** Gets Tuli's reply to a member, given the conversation so far (ending with what they just said). */
export async function reply(config: GeminiConfig, member: GuildMember, turns: Content[]): Promise<string> {
  const conversation = tidyTurns([...turns, ...avoidRepeating(turns)]);
  const text = await converse(config, systemPromptFor(member), conversation, createTools(member));
  return truncate(text.replace(/^\s*tuli\s*:\s*/i, ""), MAX_REPLY);
}

const FRIENDLY_ERRORS: Record<GeminiError["kind"], string> = {
  "rate-limit": "eep, too many people are talking to me at once and i only have two ears. try again in a minute?",
  unavailable: "my head's all foggy and i can't think. try me again in a bit?",
  blocked: "*hides behind ears* can we talk about something else? like snacks?",
  auth: "i can't chat right now! can you ask an officer to check my settings?",
  model: "i can't chat right now! can you ask an officer to check my settings?",
  other: "waa, i lost my train of thought. can you say that again?",
};

/** Problems that won't go away until staff do something, and what to tell them. */
const STAFF_ALERTS: Partial<Record<GeminiError["kind"], string>> = {
  auth: `Gemini rejected Tuli's API key, so chatting is broken. Check GEMINI_API_KEY in .env (${KEY_URL}) and restart Tuli.`,
  model: `Google doesn't offer the Gemini model Tuli uses anymore, so chatting is broken. Set GEMINI_MODEL in .env to a current one (${MODELS_URL}) and restart Tuli.`,
};

const cooldowns = new Map<string, number>();
const usage = new Map<string, { day: string; count: number }>();
let alertedStaff = false;
const inFlight = new Set<Promise<void>>();

/** Resolves once every reply Tuli is writing has been sent (for tests and screenshots). */
export async function chatsSettled(): Promise<void> {
  while (inFlight.size) await Promise.all(inFlight);
}

function usedToday(guildId: string): number {
  const today = localDate(getTimezone(guildId));
  const entry = usage.get(guildId);
  return entry?.day === today ? entry.count : 0;
}

function countUse(guildId: string) {
  usage.set(guildId, { day: localDate(getTimezone(guildId)), count: usedToday(guildId) + 1 });
}

function chatChannelAllowed(message: Message<true>): boolean {
  const allowed = getSetting(message.guildId, "aiChannelId");
  if (!allowed) return true;
  return message.channelId === allowed || (message.channel.isThread() && message.channel.parentId === allowed);
}

async function handleChat(message: Message<true>): Promise<void> {
  const config = geminiConfig();
  if (!config || !getSetting(message.guildId, "aiEnabled")) return;

  const mentioned = mentionsTuli(message);
  const repliedTo = mentioned ? null : await repliedChat(message);
  if (!mentioned && !repliedTo) return;
  // A bare "@Tuli" is just a hello; the greeting feature answers that.
  if (mentioned && !message.reference && readableText(message) === "") return;

  const quietly = { allowedMentions: { parse: [], repliedUser: false } } as const;
  if (!chatChannelAllowed(message)) {
    if (mentioned)
      await message
        .reply({
          content: `psst, come find me in <#${getSetting(message.guildId, "aiChannelId")}> and we can chat! 🐰`,
          ...quietly,
        })
        .catch(() => {});
    return;
  }

  const who = `${message.guildId}:${message.author.id}`;
  if (Date.now() - (cooldowns.get(who) ?? 0) < COOLDOWN_MS) {
    await message.react("⏳").catch(() => {});
    return;
  }
  if (usedToday(message.guildId) >= DAILY_LIMIT) {
    await message
      .reply({ content: "*flops over* i'm all talked out for today. come find me tomorrow!", ...quietly })
      .catch(() => {});
    return;
  }
  cooldowns.set(who, Date.now());
  countUse(message.guildId);

  const member = message.member ?? (await message.guild.members.fetch(message.author.id));
  await message.channel.sendTyping().catch(() => {});
  let text: string;
  try {
    const turns = [
      ...(await history(message)),
      { role: "user" as const, parts: [{ text: `${member.displayName}: ${readableText(message)}` }] },
    ];
    text = await reply(config, member, turns);
  } catch (error) {
    const kind = error instanceof GeminiError ? error.kind : "other";
    console.error(`Chat failed in ${message.guild.name}:`, error);
    const alert = STAFF_ALERTS[kind];
    if (alert && !alertedStaff) {
      alertedStaff = true;
      await sendStaffLog(message.guild, { embeds: [notice("warning", alert)] });
    }
    text = FRIENDLY_ERRORS[kind];
  }
  await message
    .reply({ content: text, ...quietly })
    .catch((error) => console.error("Couldn't send a chat reply:", error));
}

// ─── Staff controls ──────────────────────────────────────────────────────────

function textModal(
  customId: string,
  title: string,
  label: string,
  description: string,
  value: string,
  placeholder: string,
) {
  const input = new TextInputBuilder()
    .setCustomId("text")
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(4000)
    .setRequired(false)
    .setPlaceholder(placeholder);
  if (value) input.setValue(value);
  return new ModalBuilder()
    .setCustomId(customId)
    .setTitle(title)
    .addLabelComponents(new LabelBuilder().setLabel(label).setDescription(description).setTextInputComponent(input));
}

const aiAdmin: AdminGroup = {
  name: "ai",
  description: "Chatting with Tuli (powered by Google Gemini)",
  build: (group) =>
    group
      .addSubcommand((sub) => sub.setName("status").setDescription("See how chatting is set up"))
      .addSubcommand((sub) =>
        sub
          .setName("enable")
          .setDescription("Let members chat with Tuli by mentioning her")
          .addChannelOption((o) =>
            o
              .setName("channel")
              .setDescription("Only chat in this channel (leave empty for everywhere)")
              .addChannelTypes(ChannelType.GuildText),
          ),
      )
      .addSubcommand((sub) => sub.setName("disable").setDescription("Turn chatting off"))
      .addSubcommand((sub) => sub.setName("about").setDescription("Tell Tuli about the server and group"))
      .addSubcommand((sub) => sub.setName("personality").setDescription("Change how Tuli talks"))
      .addSubcommand((sub) =>
        sub
          .setName("test")
          .setDescription("Try chatting with Tuli privately")
          .addStringOption((o) =>
            o.setName("message").setDescription("What to say to Tuli").setRequired(true).setMaxLength(1000),
          ),
      ),

  async execute(interaction) {
    const { guildId } = interaction;
    const config = geminiConfig();
    const noKey = `Tuli needs a Gemini API key first. Get a free one at ${KEY_URL}, add \`GEMINI_API_KEY=...\` to Tuli's \`.env\`, then restart Tuli.`;

    switch (interaction.options.getSubcommand()) {
      case "status": {
        const enabled = getSetting(guildId, "aiEnabled") ?? false;
        const channelId = getSetting(guildId, "aiChannelId");
        const about = getSetting(guildId, "aiAbout") ?? "";
        const personality = getSetting(guildId, "aiPersonality");
        const status = embed(enabled && config ? Colors.success : Colors.brand)
          .setTitle("🤖 Chatting with Tuli")
          .addFields(
            {
              name: "Chat",
              value: enabled ? (channelId ? `On, in <#${channelId}>` : "On, everywhere") : "Off",
              inline: true,
            },
            { name: "Gemini key", value: config ? `✅ Set · \`${config.model}\`` : "❌ Missing", inline: true },
            { name: "Replies today", value: `${usedToday(guildId)} / ${DAILY_LIMIT}`, inline: true },
            {
              name: "What Tuli knows",
              value: about ? truncate(about, 300) : "Nothing yet. Add it with `/admin ai about`.",
            },
            {
              name: "Personality",
              value: personality
                ? `Custom: ${truncate(personality.split("\n")[0] ?? "", 150)}`
                : "The default (a very expressive little moon bunny)",
            },
            {
              name: "Privacy",
              value:
                "With a free Gemini key, Google may use what members say to Tuli to improve its products, and people may review it. Members should know that before chatting.",
            },
          );
        await interaction.reply({ embeds: [status], flags: MessageFlags.Ephemeral });
        return;
      }

      case "enable": {
        if (!config) {
          await replyNotice(interaction, "error", noKey);
          return;
        }
        const channel = interaction.options.getChannel("channel", false, [ChannelType.GuildText]);
        setSetting(guildId, "aiEnabled", true);
        setSetting(guildId, "aiChannelId", channel?.id);
        const tip = getSetting(guildId, "aiAbout") ? "" : "\nNext: tell Tuli about your group with `/admin ai about`.";
        await replyNotice(
          interaction,
          "success",
          `Chatting is on${channel ? ` in ${channel}` : " everywhere"}. Members mention Tuli to talk, and she remembers the conversation.${tip}\n` +
            "-# Heads up: with a free Gemini key, Google may use what people say to Tuli to improve its products. Let your members know.",
        );
        return;
      }

      case "disable": {
        setSetting(guildId, "aiEnabled", false);
        await replyNotice(interaction, "success", "Chatting is off. Mentioning Tuli just gets a hello again.");
        return;
      }

      case "about": {
        await interaction.showModal(
          textModal(
            "ai-about",
            "What should Tuli know?",
            "About this server and group",
            "What the group is, what you do, when you meet, who the officers are, links, inside jokes...",
            getSetting(guildId, "aiAbout") ?? "",
            "e.g. We're ASU at Iowa State. GBMs are every other Thursday at 6:30 in the MU...",
          ),
        );
        return;
      }

      case "personality": {
        await interaction.showModal(
          textModal(
            "ai-personality",
            "Tuli's personality",
            "How Tuli talks",
            "Clear it all out to go back to the default.",
            getSetting(guildId, "aiPersonality") ?? DEFAULT_PERSONALITY,
            "Describe who Tuli is and how she talks",
          ),
        );
        return;
      }

      case "test": {
        if (!config) {
          await replyNotice(interaction, "error", noKey);
          return;
        }
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const said = interaction.options.getString("message", true);
        try {
          const text = await reply(config, interaction.member, [
            { role: "user", parts: [{ text: `${interaction.member.displayName}: ${said}` }] },
          ]);
          // A full-length reply leaves about 100 of Discord's 2,000 characters for the quote.
          await interaction.editReply({ content: `> ${truncate(said, 90)}\n${text}` });
        } catch (error) {
          const kind = error instanceof GeminiError ? error.kind : "other";
          await replyNotice(
            interaction,
            "error",
            `Gemini said no (${kind}): ${error instanceof Error ? error.message : error}`,
          );
        }
        return;
      }
    }
  },
};

const modals: ModalHandler[] = [
  {
    prefix: "ai-about",
    async execute(interaction) {
      if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
        await replyNotice(interaction, "error", "Only staff with Manage Server can change this.");
        return;
      }
      const text = interaction.fields.getTextInputValue("text").trim();
      setSetting(interaction.guildId, "aiAbout", text || undefined);
      await replyNotice(
        interaction,
        "success",
        text ? "Got it. Tuli knows about your group now." : "Cleared what Tuli knows about the group.",
      );
    },
  },
  {
    prefix: "ai-personality",
    async execute(interaction) {
      if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
        await replyNotice(interaction, "error", "Only staff with Manage Server can change this.");
        return;
      }
      const text = interaction.fields.getTextInputValue("text").trim();
      const custom = text && text !== DEFAULT_PERSONALITY ? text : undefined;
      setSetting(interaction.guildId, "aiPersonality", custom);
      await replyNotice(
        interaction,
        "success",
        custom
          ? "Tuli's personality is updated. Try it with `/admin ai test`."
          : "Tuli is back to her default personality.",
      );
    },
  },
];

export function chatEnabled(guildId: string): boolean {
  return !!geminiConfig() && (getSetting(guildId, "aiEnabled") ?? false);
}

export const chatFeature: Feature = {
  name: "Chat",
  admin: aiAdmin,
  modals,
  // Chatting waits on Gemini, so it runs in the background instead of holding up XP and the rest.
  async onMessage(message) {
    const task: Promise<void> = handleChat(message)
      .catch((error) => console.error("Chat failed:", error))
      .finally(() => inFlight.delete(task));
    inFlight.add(task);
  },

  describeSettings(guild) {
    const config = geminiConfig();
    const enabled = getSetting(guild.id, "aiEnabled") ?? false;
    const channelId = getSetting(guild.id, "aiChannelId");
    const lines = [
      enabled ? (channelId ? `On, in <#${channelId}>` : "On, everywhere") : "Off. Turn it on with `/admin ai enable`.",
    ];
    if (!config) lines.push(`⚠️ Needs a Gemini API key in \`.env\` (free at ${KEY_URL}).`);
    else if (enabled && !getSetting(guild.id, "aiAbout"))
      lines.push("⚠️ Tell Tuli about your group with `/admin ai about`.");
    return [{ name: "🤖 Chat", value: lines.join("\n") }];
  },
};
