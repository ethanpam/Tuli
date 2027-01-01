// Spots the scams that hit community servers: fake Discord/Steam links, "free Nitro"
// bait, compromised accounts blasting one message into every channel, and the classic
// "giving away my MacBook, DM me" post. Pure logic, so it's easy to test.
import { truncate } from "../../ui.js";

export interface Verdict {
  /** "block" = delete and time out right away; "flag" = ask staff to take a look. */
  action: "block" | "flag";
  reasons: string[];
}

// Real domains. Anything that looks like these but isn't one of them is a phishing site.
const OFFICIAL_DOMAINS = [
  "discord.com",
  "discord.gg",
  "discord.gift",
  "discord.gifts",
  "discord.new",
  "discord.dev",
  "discord.media",
  "discord.store",
  "discordapp.com",
  "discordapp.net",
  "discordstatus.com",
  "discordmerch.com",
  "discordquests.com",
  "discord.co",
  // Activities (games in voice channels)
  "discordsays.com",
  "discordactivities.com",
  "discord-activities.com",
  "discordpartygames.com",
  "steamcommunity.com",
  "steampowered.com",
  "steamstatic.com",
  "steamgames.com",
  "steam.tv",
];
// Well-known sites that have "discord" in their name without pretending to be Discord.
const TRUSTED_SITES = [
  "discord.js.org",
  "discordjs.guide",
  "discordpy.readthedocs.io",
  "discord.me",
  "discord.bots.gg",
  "discordbotlist.com",
  "discords.com",
  "discordservers.com",
];
const IMPERSONATED = ["discord", "discordapp", "discordnitro", "steamcommunity", "steampowered"];

// Like a browser, takes everything up to a slash or space: "https://discord.com;@evil.ru" opens evil.ru.
// It only looks ahead, so the second link in "[https://a.com](https://b.com)" is found too.
const URL_PATTERN = /\bhttps?:\/\/(?=([^\s/\\?#<>]+))/gi;
/** [text](link): what people see isn't where it goes. */
const MASKED_LINK_PATTERN = /\[([^\]]+)\]\(<?(https?:\/\/[^\s)>]+)/gi;
const INVITE_PATTERN = /\bdiscord(app)?\.(gg|com\/invite)\//i;

export function linkDomains(content: string): string[] {
  return [...content.matchAll(URL_PATTERN)].map((match) =>
    (match[1] ?? "")
      .toLowerCase()
      .replace(/\]\(https?:$/, "") // the start of the second link in "[https://a.com](https://b.com)"
      .replace(/[^\p{L}\p{N}]+$/u, "") // punctuation after the link, as in "(https://discord.com),"
      .replace(/:\d+$/, "")
      .replace(/^www\./, ""),
  );
}

function isOn(domains: string[], host: string): boolean {
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function isOfficial(host: string): boolean {
  return isOn(OFFICIAL_DOMAINS, host);
}

/** Links whose text says Discord or Steam but that go somewhere else: "[steamcommunity.com/gift](https://evil.ru)". */
function disguisedLinks(content: string): string[] {
  return [...content.matchAll(MASKED_LINK_PATTERN)].flatMap(([, label = "", url = ""]) => {
    const claimed = /[a-z0-9.-]+\.[a-z]{2,}/.exec(label.toLowerCase())?.[0] ?? "";
    const [actual = ""] = linkDomains(url);
    return isOfficial(claimed) && !isOfficial(actual) ? [`says ${claimed} but goes to ${actual}`] : [];
  });
}

/** Undoes common letter swaps: "dlsc0rd" → "discord". */
function unLeet(text: string): string {
  return text
    .replace(/0/g, "o")
    .replace(/[1l|]/g, "i")
    .replace(/3/g, "e")
    .replace(/5/g, "s")
    .replace(/[^a-z]/g, "");
}

/** How many typos apart two words are: a letter added, dropped, changed, or swapped with the next one. */
function typosApart(a: string, b: string): number {
  const typos = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const changed = typos[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1);
      const swapped =
        i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? typos[i - 2]![j - 2]! + 1 : Infinity;
      typos[i]![j] = Math.min(typos[i - 1]![j]! + 1, typos[i]![j - 1]! + 1, changed, swapped);
    }
  }
  return typos[a.length]![b.length]!;
}

/** A domain pretending to be Discord or Steam, like "dlscord.gift" or "steamcommunlty.ru". */
export function isLookalikeDomain(host: string): boolean {
  if (isOfficial(host) || isOn(TRUSTED_SITES, host)) return false;
  const imitated = IMPERSONATED.map(unLeet);
  return host.split(".").some((label) => {
    // Some pairs of letters pass for one: "discorcl", "stearncommunity".
    const merged = label.replaceAll("cl", "d").replaceAll("rn", "m").replaceAll("vv", "w");
    const spellings = [label, merged].map(unLeet);
    const foreignLetters = /[^\x00-\x7f]/.test(label); // like a Cyrillic "о", which looks the same as ours
    return imitated.some((name) => {
      // "discord" is short enough that two typos away is another real word, like Discogs or DISBOARD.
      const allowed = name.length > 8 || foreignLetters ? 2 : 1;
      return spellings.some((plain) => plain.includes(name) || typosApart(plain, name) <= allowed);
    });
  });
}

// For Steam it has to mention a gift: "free on Steam this weekend" is just a sale.
const GIFT_BAIT =
  /\b(free|gift|claim|giveaway|airdrop)\b[\s\S]{0,40}\bnitro\b|\bnitro\b[\s\S]{0,40}\b(free|gift|claim|giveaway|airdrop)\b|\bgift\b[\s\S]{0,40}\bsteam\b|\bsteam\b[\s\S]{0,40}\bgift\b/i;
const MASS_PING = /@(everyone|here)\b/;
const GIVEAWAY_BAIT =
  /\b(giving away|give away|giveaway|selling|for free)\b[^\n]{0,80}\b(mac ?book|laptop|i ?pad|iphone|ps5|playstation|xbox|nintendo switch|airpods|tickets?|gpu|graphics card|monitor|camera)\b/i;
const CONTACT_ME = /\b(dm|dms|message me|text me|hmu|first come|interested)\b/i;

export interface MessageFacts {
  content: string;
  /** Whether the author is allowed to ping @everyone (if not, "@everyone" in a message is a red flag). */
  canMentionEveryone: boolean;
}

/** Checks one message on its own. Returns null if it looks fine. */
export function checkMessage({ content: written, canMentionEveryone }: MessageFacts): Verdict | null {
  const content = written.replace(/\p{DI}/gu, ""); // invisible characters, used to sneak words past filters
  const domains = linkDomains(content);
  const block: string[] = [];

  const fakes = [...new Set(domains.filter(isLookalikeDomain))];
  if (fakes.length) block.push(`Links to a fake Discord/Steam site (${truncate(fakes.join(", "), 200)})`);
  const disguised = disguisedLinks(content);
  if (disguised.length) block.push(`Disguised link (${truncate(disguised.join(", "), 200)})`);
  // Links to Discord or Steam themselves are fine, except invites, which lead to scam servers.
  const leadsElsewhere = !domains.every(isOfficial) || INVITE_PATTERN.test(content);
  if (leadsElsewhere && GIFT_BAIT.test(content)) block.push("Free Nitro/Steam gift bait with a link");
  if (domains.length && !canMentionEveryone && MASS_PING.test(content))
    block.push("Tried to ping @everyone with a link");
  if (block.length) return { action: "block", reasons: block };

  if (GIVEAWAY_BAIT.test(content) && CONTACT_ME.test(content)) {
    return {
      action: "flag",
      reasons: ['Looks like a "giving away my ..., DM me" scam, often posted by hacked accounts'],
    };
  }
  return null;
}

interface RecentMessage {
  channelId: string;
  messageId: string;
  key: string;
  at: number;
}

/**
 * Remembers each person's recent messages to catch the same message being posted in
 * several channels at once, which is how hacked accounts spread scams.
 */
export class RepeatTracker {
  private recent = new Map<string, RecentMessage[]>();

  constructor(
    private readonly windowMs = 60_000,
    private readonly channelLimit = 3,
  ) {}

  /** Records a message. Returns every recent copy (including this one) if it's in too many channels. */
  record(guildId: string, userId: string, message: RecentMessage): RecentMessage[] | null {
    const who = `${guildId}:${userId}`;
    const fresh = (this.recent.get(who) ?? []).filter((m) => message.at - m.at <= this.windowMs);
    fresh.push(message);
    this.recent.set(who, fresh);

    const copies = fresh.filter((m) => m.key === message.key);
    return new Set(copies.map((m) => m.channelId)).size < this.channelLimit ? null : copies;
  }

  /** Drops people who haven't posted recently, so memory doesn't grow forever. */
  sweep(now: number): void {
    for (const [who, messages] of this.recent) {
      if (messages.every((m) => now - m.at > this.windowMs)) this.recent.delete(who);
    }
  }
}

/** What counts as "the same message": same text ignoring case/spacing, or the same attachments. */
export function repeatKey(content: string, attachments: string[]): string | null {
  const text = content.toLowerCase().replace(/\s+/g, " ").trim();
  if (text.length >= 8 || linkDomains(content).length) return `text:${text}`;
  if (attachments.length) return `files:${attachments.sort().join("|")}`;
  return null; // too short to judge ("lol", "ok")
}
