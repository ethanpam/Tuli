import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  escapeMarkdown,
  GatewayIntentBits,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  time,
  TimestampStyles,
  type Guild,
  type GuildMember,
  type Message,
  type MessageComponentInteraction,
} from "discord.js";
import { getSetting, setSetting } from "../../settings.js";
import { sendStaffLog } from "../../staff-log.js";
import { STOP, type AdminGroup, type ComponentHandler, type Feature, type SlashCommand } from "../../types.js";
import { Colors, embed, notice, plural, replyNotice, truncate } from "../../ui.js";
import { checkMessage, RepeatTracker, repeatKey } from "./detector.js";
import { addWarning, deleteWarning, listWarnings } from "./store.js";

const DEFAULT_TIMEOUT_MINUTES = 24 * 60;
const TIMEOUT_CHOICES = [
  { name: "Don't time out", value: 0 },
  { name: "10 minutes", value: 10 },
  { name: "1 hour", value: 60 },
  { name: "6 hours", value: 6 * 60 },
  { name: "1 day", value: 24 * 60 },
  { name: "1 week", value: 7 * 24 * 60 },
];

const tracker = new RepeatTracker();

type Copy = { channelId: string; messageId: string };

/** A scam Tuli reported. Copies sent within a minute join it, so a blast makes one report and one DM. */
interface ScamCase {
  at: number;
  /** Each copy's message ID, and the channel it was in. */
  copies: Map<string, string>;
  deleted: number;
  report?: Promise<Message | null>;
  updating?: boolean;
}

/** Each person's latest case, until staff handle it. */
const cases = new Map<string, ScamCase>();
const SAME_BLAST_MS = 60_000;

function durationLabel(minutes: number): string {
  return TIMEOUT_CHOICES.find((choice) => choice.value === minutes)?.name ?? plural(minutes, "minute");
}

function timeoutMinutes(guildId: string): number {
  return getSetting(guildId, "scamTimeoutMinutes") ?? DEFAULT_TIMEOUT_MINUTES;
}

/** Message text in a code block, safe from breaking out of it. Leaves room in a field (1,024) for a link after it. */
function quoted(content: string): string {
  return content ? `\`\`\`\n${truncate(content.replaceAll("```", "`​``"), 900)}\n\`\`\`` : "*(attachments only)*";
}

function memberFields(member: GuildMember) {
  return [
    { name: "Member", value: `${member}\n${escapeMarkdown(member.user.username)} · \`${member.id}\``, inline: true },
    { name: "Account created", value: time(member.user.createdAt, TimestampStyles.RelativeTime), inline: true },
    {
      name: "Joined",
      value: member.joinedAt ? time(member.joinedAt, TimestampStyles.RelativeTime) : "Unknown",
      inline: true,
    },
  ];
}

async function timeOut(member: GuildMember, minutes: number, reason: string): Promise<boolean> {
  if (minutes <= 0 || !member.moderatable) return false;
  return member.timeout(minutes * 60_000, reason).then(
    () => true,
    () => false,
  );
}

async function warnHackedAccount(member: GuildMember, minutes: number, timedOut: boolean) {
  const muted = timedOut ? ` and muted you for ${durationLabel(minutes)}` : "";
  await member
    .send({
      embeds: [
        notice(
          "warning",
          `A message you sent in **${escapeMarkdown(member.guild.name)}** looked like a scam, so Tuli removed it${muted}.\n\n` +
            "**If you didn't send it, your account may be hacked.** Change your Discord password, turn on two-factor authentication, " +
            "then let the server's staff know.",
        ),
      ],
    })
    .catch(() => {});
}

/** A scam's pictures, blurred, for staff to see. Deleting a message deletes its pictures too, so this has to come first. */
async function savePictures(message: Message): Promise<AttachmentBuilder[]> {
  const pictures = message.attachments
    .filter((file) => file.contentType?.startsWith("image/") && file.size < 5_000_000)
    .first(4);
  const saved = await Promise.allSettled(
    pictures.map(async ({ name, url }) => {
      const response = await fetch(url, { signal: AbortSignal.timeout(3_000) });
      if (!response.ok) return [];
      return new AttachmentBuilder(Buffer.from(await response.arrayBuffer()), { name }).setSpoiler();
    }),
  );
  return saved.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
}

async function deleteCopies(guild: Guild, scam: ScamCase, copies: Copy[]) {
  for (const { channelId, messageId } of copies) {
    const channel = guild.channels.cache.get(channelId);
    if (!channel?.isTextBased()) continue;
    await channel.messages.delete(messageId).then(
      () => scam.deleted++,
      () => {},
    );
  }
}

/** Every channel a scam was in. A field holds 1,024 characters, which is about 44 channels. */
function whereField({ copies, deleted }: ScamCase) {
  const channels = [...new Set(copies.values())].map((id) => `<#${id}>`);
  const more = channels.length > 40 ? ` and ${channels.length - 40} more` : "";
  return { name: "Where", value: `${channels.slice(0, 40).join(" ")}${more}\nDeleted ${plural(deleted, "message")}` };
}

/** Times out whoever sent a scam, deletes every copy, and posts the case for staff to decide on. */
async function blockScam(
  message: Message<true>,
  member: GuildMember,
  reasons: string[],
  scam: ScamCase,
  copies: Copy[],
): Promise<Message | null> {
  const { guild } = message;
  const minutes = timeoutMinutes(guild.id);
  const [timedOut, pictures] = await Promise.all([
    timeOut(member, minutes, `Tuli: ${reasons[0]}`), // first, so they can't keep posting
    savePictures(message),
  ]);
  await deleteCopies(guild, scam, copies);
  await warnHackedAccount(member, minutes, timedOut);

  const files = escapeMarkdown(message.attachments.map((file) => file.name).join(", "));
  const report = embed(Colors.danger)
    .setTitle("🚨 Blocked a likely scam")
    .setThumbnail(member.displayAvatarURL())
    .addFields(
      ...memberFields(member),
      { name: "Why", value: reasons.map((reason) => `• ${reason}`).join("\n") },
      whereField(scam),
      { name: "Message", value: quoted(message.content) + (files && `\n📎 ${truncate(files, 100)}`) },
      {
        name: "Timeout",
        value: timedOut
          ? durationLabel(minutes)
          : minutes
            ? "⚠️ Couldn't time them out. Tuli's role may be too low."
            : "None, because timeouts are turned off.",
      },
    )
    .setTimestamp();
  if (timedOut) report.setFooter({ text: "Dismiss closes this case and lets the timeout run out." });
  const button = (action: string, label: string, style = ButtonStyle.Secondary) =>
    new ButtonBuilder().setCustomId(`mod:${action}:${member.id}`).setLabel(label).setStyle(style);
  const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
    button("kick", "Kick", ButtonStyle.Danger),
    ...(timedOut ? [button("untimeout", "Remove timeout")] : []),
    button("dismiss", "Dismiss"),
  );
  const post = { embeds: [report], components: [buttons] };
  const posted = await sendStaffLog(guild, { ...post, files: pictures });
  // Tuli may not be allowed to attach files there, and the case matters more than its pictures.
  return posted ?? (pictures.length ? sendStaffLog(guild, post) : null);
}

/** Deletes copies of a scam that came in after the first, and adds their channels to its report. */
async function addToCase(guild: Guild, scam: ScamCase, copies: Copy[]) {
  // Leave the ones it already has to blockScam, which saves the pictures before it deletes them.
  const late = copies.filter(({ messageId }) => !scam.copies.has(messageId));
  for (const { messageId, channelId } of late) scam.copies.set(messageId, channelId);
  await deleteCopies(guild, scam, late);
  if (scam.updating) return; // the update that's waiting for the report will include these
  scam.updating = true;
  const report = await scam.report;
  scam.updating = false;
  const [current] = report?.embeds ?? [];
  if (!report || !current) return;
  const fields = current.fields.map((field) => (field.name === "Where" ? whereField(scam) : field));
  await report.edit({ embeds: [EmbedBuilder.from(current).setFields(fields)] }).catch(() => {});
}

/** Asks staff to look at something suspicious without acting on it. */
async function flagForReview(message: Message<true>, member: GuildMember, reasons: string[]) {
  const report = embed(Colors.warning)
    .setTitle("⚠️ Possible scam")
    .setThumbnail(member.displayAvatarURL())
    .addFields(
      ...memberFields(member),
      { name: "Why", value: reasons.map((reason) => `• ${reason}`).join("\n") },
      { name: "Message", value: `${quoted(message.content)}\n[Jump to message](${message.url})` },
    )
    .setTimestamp();
  const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`mod:punish:${member.id}:${message.channelId}:${message.id}`)
      .setLabel("Delete & time out")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("mod:fine").setLabel("Looks fine").setStyle(ButtonStyle.Secondary),
  );
  await sendStaffLog(message.guild, { embeds: [report], components: [buttons] });
}

/** Adds a "Handled" line to a report and removes its buttons (and the note about them). Call deferUpdate() first. */
async function closeReport(
  interaction: MessageComponentInteraction<"cached">,
  outcome: string,
  messageId = interaction.message.id,
) {
  const message =
    messageId === interaction.message.id
      ? interaction.message
      : await interaction.channel?.messages.fetch(messageId).catch(() => null);
  const [original] = message?.embeds ?? [];
  if (!message || !original) return;
  const updated = EmbedBuilder.from(original)
    .addFields({ name: "Handled", value: `${outcome} by ${interaction.user}` })
    .setFooter(null);
  if (messageId === interaction.message.id) await interaction.editReply({ embeds: [updated], components: [] });
  else await message.edit({ embeds: [updated], components: [] });
}

const REQUIRED: Record<string, bigint> = {
  kick: PermissionFlagsBits.KickMembers,
  "kick-confirm": PermissionFlagsBits.KickMembers,
  untimeout: PermissionFlagsBits.ModerateMembers,
  dismiss: PermissionFlagsBits.ModerateMembers,
  punish: PermissionFlagsBits.ModerateMembers,
  fine: PermissionFlagsBits.ModerateMembers,
};

const reportButtons: ComponentHandler = {
  prefix: "mod",
  async execute(interaction, [action = "", userId = "", ...rest]) {
    const needed = REQUIRED[action];
    if (!needed || !interaction.memberPermissions.has(needed)) {
      await replyNotice(interaction, "error", "You don't have permission to do that.");
      return;
    }
    const { guild } = interaction;
    // Discord gives up on a click after 3 seconds, so answer it before the slow work ("kick" answers right away).
    if (action !== "kick") {
      await interaction.deferUpdate();
      cases.delete(`${guild.id}:${userId}`); // staff are handling it, so this person's next scam is a new case
    }

    switch (action) {
      case "kick": {
        // Ask first, so a misclick can't kick anyone.
        const confirm = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`mod:kick-confirm:${userId}:${interaction.message.id}`)
            .setLabel("Yes, kick them")
            .setStyle(ButtonStyle.Danger),
        );
        await interaction.reply({
          embeds: [notice("warning", `Kick <@${userId}> from the server? They can rejoin if they have an invite.`)],
          components: [confirm],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      case "kick-confirm": {
        const [reportId] = rest;
        const kicked = await guild.members.kick(userId, `Scam, kicked by ${interaction.user.username} via Tuli`).then(
          () => true,
          () => false,
        );
        if (!kicked) {
          await interaction.editReply({
            embeds: [
              notice(
                "error",
                "Tuli couldn't kick them. They may have left already. If not, Tuli needs the **Kick Members** permission and a role above theirs.",
              ),
            ],
            components: [],
          });
          return;
        }
        await interaction.editReply({ embeds: [notice("success", `Kicked <@${userId}>.`)], components: [] });
        if (reportId) await closeReport(interaction, "👢 Kicked", reportId);
        return;
      }
      case "untimeout": {
        const member = await guild.members.fetch(userId).catch(() => null);
        const removed = await member?.timeout(null, `Timeout removed by ${interaction.user.username} via Tuli`).then(
          () => true,
          () => false,
        );
        if (removed) await closeReport(interaction, "✅ Timeout removed");
        else
          await replyNotice(
            interaction,
            "error",
            "Discord wouldn't let Tuli remove the timeout. They may have left the server, or Tuli's role may be below theirs.",
          );
        return;
      }
      case "dismiss": {
        await closeReport(interaction, "📁 Dismissed");
        return;
      }
      case "punish": {
        const [channelId = "", messageId = ""] = rest;
        const channel = guild.channels.cache.get(channelId);
        if (channel?.isTextBased()) await channel.messages.delete(messageId).catch(() => {});
        const member = await guild.members.fetch(userId).catch(() => null);
        const minutes = timeoutMinutes(guild.id) || 60;
        const timedOut = member
          ? await timeOut(member, minutes, `Scam, confirmed by ${interaction.user.username}`)
          : false;
        if (member) await warnHackedAccount(member, minutes, timedOut);
        await closeReport(
          interaction,
          timedOut ? `🗑️ Deleted and timed out for ${durationLabel(minutes)}` : "🗑️ Deleted",
        );
        return;
      }
      case "fine": {
        await closeReport(interaction, "👍 Marked as fine");
        return;
      }
    }
  },
};

const modCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("mod")
    .setDescription("Moderator tools")
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addSubcommand((sub) =>
      sub
        .setName("warn")
        .setDescription("Warn someone (they get a DM, and it's kept on record)")
        .addUserOption((o) => o.setName("member").setDescription("Who to warn").setRequired(true))
        .addStringOption((o) => o.setName("reason").setDescription("Why").setRequired(true).setMaxLength(300)),
    )
    .addSubcommand((sub) =>
      sub
        .setName("warnings")
        .setDescription("See someone's warnings")
        .addUserOption((o) => o.setName("member").setDescription("Whose warnings").setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName("unwarn")
        .setDescription("Remove a warning")
        .addIntegerOption((o) =>
          o.setName("id").setDescription("The warning ID from /mod warnings").setRequired(true).setMinValue(1),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("purge")
        .setDescription("Delete recent messages in this channel")
        .addIntegerOption((o) =>
          o.setName("amount").setDescription("How many (up to 100)").setRequired(true).setMinValue(1).setMaxValue(100),
        )
        .addUserOption((o) => o.setName("member").setDescription("Only delete this person's messages")),
    ),

  async execute(interaction) {
    const { guild } = interaction;
    const moderator = escapeMarkdown(interaction.member.displayName);

    switch (interaction.options.getSubcommand()) {
      case "warn": {
        const user = interaction.options.getUser("member", true);
        const reason = interaction.options.getString("reason", true);
        if (user.bot) {
          await replyNotice(interaction, "error", "Bots can't be warned.");
          return;
        }
        await interaction.deferReply({ flags: MessageFlags.Ephemeral }); // sending the DM can take a moment
        addWarning(guild.id, user.id, interaction.user.id, reason);
        const count = listWarnings(guild.id, user.id).length;
        const dm = await user
          .send({
            embeds: [
              notice("warning", `You were warned in **${escapeMarkdown(guild.name)}**: ${escapeMarkdown(reason)}`),
            ],
          })
          .then(
            () => true,
            () => false,
          );
        await replyNotice(
          interaction,
          "success",
          `Warned ${user} (warning #${count}).${dm ? "" : " They have DMs off, so they weren't told."}`,
        );
        await sendStaffLog(guild, {
          embeds: [notice("warning", `**${moderator}** warned ${user} (warning #${count}): ${escapeMarkdown(reason)}`)],
        });
        return;
      }

      case "warnings": {
        const user = interaction.options.getUser("member", true);
        const warnings = listWarnings(guild.id, user.id);
        const lines = warnings.map(
          (warning) =>
            `\`ID ${warning.id}\` ${escapeMarkdown(warning.reason)}\n-# by <@${warning.moderator_id}> ${time(Math.floor(warning.created_at / 1000), TimestampStyles.RelativeTime)}`,
        );
        const list = embed(warnings.length ? Colors.warning : Colors.success)
          .setTitle(`${user.displayName}: ${plural(warnings.length, "warning")}`)
          .setDescription(truncate(lines.join("\n") || "No warnings. 🎉", 4096));
        await interaction.reply({ embeds: [list], flags: MessageFlags.Ephemeral });
        return;
      }

      case "unwarn": {
        const warning = deleteWarning(guild.id, interaction.options.getInteger("id", true));
        if (!warning) {
          await replyNotice(interaction, "error", "There's no warning with that ID.");
          return;
        }
        await replyNotice(
          interaction,
          "success",
          `Removed a warning from <@${warning.user_id}>: ${escapeMarkdown(warning.reason)}`,
        );
        await sendStaffLog(guild, {
          embeds: [
            notice(
              "info",
              `**${moderator}** removed a warning from <@${warning.user_id}>: ${escapeMarkdown(warning.reason)}`,
            ),
          ],
        });
        return;
      }

      case "purge": {
        const channel = interaction.channel;
        if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageMessages) || !channel || channel.isDMBased()) {
          await replyNotice(interaction, "error", "You need Manage Messages to purge.");
          return;
        }
        const amount = interaction.options.getInteger("amount", true);
        const target = interaction.options.getUser("member");
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const recent = await channel.messages.fetch({ limit: 100 });
        const toDelete = [...recent.filter((message) => !target || message.author.id === target.id).values()].slice(
          0,
          amount,
        );
        // Discord only bulk-deletes messages younger than two weeks.
        const deleted = await channel.bulkDelete(toDelete, true).then(
          (removed) => removed.size,
          () => null,
        );
        if (deleted === null) {
          await replyNotice(
            interaction,
            "error",
            `Discord wouldn't let Tuli delete messages here. Give it Manage Messages in ${channel}.`,
          );
          return;
        }
        const skipped = toDelete.length - deleted;
        await replyNotice(
          interaction,
          deleted ? "success" : "error",
          `Deleted ${plural(deleted, "message")}${target ? ` from ${target}` : ""}.${skipped ? ` ${plural(skipped, "message")} were older than two weeks, which Discord doesn't allow bulk-deleting.` : ""}`,
        );
        if (deleted)
          await sendStaffLog(guild, {
            embeds: [
              notice(
                "info",
                `**${moderator}** purged ${plural(deleted, "message")}${target ? ` from ${target}` : ""} in ${channel}.`,
              ),
            ],
          });
        return;
      }
    }
  },
};

const protectionAdmin: AdminGroup = {
  name: "protection",
  description: "Scam protection",
  build: (group) =>
    group
      .addSubcommand((sub) =>
        sub
          .setName("configure")
          .setDescription("Turn scam protection on or off, and choose the timeout")
          .addBooleanOption((o) => o.setName("enabled").setDescription("Delete likely scams automatically"))
          .addIntegerOption((o) =>
            o.setName("timeout").setDescription("How long to time out whoever posted it").addChoices(TIMEOUT_CHOICES),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("test")
          .setDescription("See what Tuli would do with a message, without posting it")
          .addStringOption((o) => o.setName("message").setDescription("The message text").setRequired(true)),
      ),

  async execute(interaction) {
    const { guildId } = interaction;
    if (interaction.options.getSubcommand() === "test") {
      const verdict = checkMessage({
        content: interaction.options.getString("message", true),
        canMentionEveryone: false,
      });
      const text = !verdict
        ? "Tuli would let this through."
        : `Tuli would ${verdict.action === "block" ? "**delete it and time out the sender**" : "**flag it for staff**"}:\n${verdict.reasons.map((r) => `• ${r}`).join("\n")}`;
      await replyNotice(interaction, verdict ? "warning" : "success", text);
      return;
    }

    const enabled = interaction.options.getBoolean("enabled");
    const timeout = interaction.options.getInteger("timeout");
    if (enabled !== null) setSetting(guildId, "scamProtection", enabled);
    if (timeout !== null) setSetting(guildId, "scamTimeoutMinutes", timeout);
    const on = getSetting(guildId, "scamProtection") ?? true;
    const minutes = timeoutMinutes(guildId);
    await replyNotice(
      interaction,
      "success",
      on
        ? `Scam protection is **on**. Tuli deletes likely scams${minutes ? ` and times out the sender for ${durationLabel(minutes)}` : ""}.`
        : "Scam protection is **off**.",
    );
  },
};

function canReadMessages(guild: Guild): boolean {
  return guild.client.options.intents.has(GatewayIntentBits.MessageContent);
}

export const moderationFeature: Feature = {
  name: "Moderation",
  slashCommands: [modCommand],
  components: [reportButtons],
  admin: protectionAdmin,
  permissions: {
    ManageMessages: "delete scams and purge messages",
    ModerateMembers: "time out scammers",
    KickMembers: "kick people from scam reports",
    AttachFiles: "show staff the pictures in a scam",
  },

  onReady() {
    setInterval(() => tracker.sweep(Date.now()), 5 * 60_000);
  },

  async onMessage(message) {
    if (getSetting(message.guildId, "scamProtection") === false || !canReadMessages(message.guild)) return;
    const member = message.member;
    if (!member || member.permissions.has(PermissionFlagsBits.ManageMessages)) return;

    const verdict = checkMessage({
      content: message.content,
      canMentionEveryone: message.channel.permissionsFor(member).has(PermissionFlagsBits.MentionEveryone),
    });
    const key = repeatKey(
      message.content,
      [...message.attachments.values()].map((file) => `${file.name}:${file.size}`),
    );
    const burst = key
      ? tracker.record(message.guildId, member.id, {
          channelId: message.channelId,
          messageId: message.id,
          key,
          at: message.createdTimestamp,
        })
      : null;

    if (burst || verdict?.action === "block") {
      const copies = burst ?? [{ channelId: message.channelId, messageId: message.id }];
      const who = `${message.guildId}:${member.id}`;
      const known = cases.get(who);
      if (known && Date.now() - known.at < SAME_BLAST_MS) {
        await addToCase(message.guild, known, copies);
        return STOP;
      }
      const reasons = [...(verdict?.action === "block" ? verdict.reasons : [])];
      if (burst) reasons.push("Posted the same message in several channels within a minute");
      const scam: ScamCase = {
        at: Date.now(),
        copies: new Map(copies.map(({ messageId, channelId }) => [messageId, channelId])),
        deleted: 0,
      };
      cases.set(who, scam);
      scam.report = blockScam(message, member, reasons, scam, copies);
      await scam.report;
      return STOP;
    }
    if (verdict?.action === "flag") await flagForReview(message, member, verdict.reasons);
  },

  describeSettings(guild) {
    const on = getSetting(guild.id, "scamProtection") ?? true;
    const minutes = timeoutMinutes(guild.id);
    const lines = [
      on ? `On · ${minutes ? `times out for ${durationLabel(minutes)}` : "deletes without timing out"}` : "Off",
    ];
    if (on && !canReadMessages(guild)) {
      lines.push(
        "⚠️ Tuli can't read messages yet. Turn on **Message Content Intent** in the Discord Developer Portal → Bot, then restart Tuli.",
      );
    }
    if (on && !getSetting(guild.id, "logChannelId"))
      lines.push("⚠️ Set a staff log channel, or staff won't see who Tuli times out.");
    return [{ name: "🛡️ Scam protection", value: lines.join("\n") }];
  },
};
