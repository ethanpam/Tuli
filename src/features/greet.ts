import type { Feature } from "../types.js";
import { commandMention } from "../ui.js";
import { chatEnabled, chatWillAnswer, mentionsTuli } from "./chat/index.js";

const greetings = ["hi hi", "hiii", "waaa, hi", "eep! hi", "honk! hi"];

export const greetFeature: Feature = {
  name: "Greeting",

  async onMessage(message) {
    if (!mentionsTuli(message) || chatWillAnswer(message)) return;
    const greeting = greetings[Math.floor(Math.random() * greetings.length)];
    const name = message.member?.displayName ?? message.author.displayName;
    try {
      const help = commandMention(message.client, "tuli");
      const invite = chatEnabled(message.guildId)
        ? `ask me anything, or use ${help} to see what i can do!`
        : `use ${help} to see what i can do!`;
      await message.reply(`${greeting} ${name}! 👋 ${invite}`);
    } catch (error) {
      // Usually means Tuli lacks Send Messages permission in this channel.
      console.error(`Couldn't reply in #${message.channelId}:`, error);
    }
  },
};
