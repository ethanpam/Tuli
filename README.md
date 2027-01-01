<p align="center">
  <img src="docs/images/banner.png" alt="Three Tulis, white bunnies with red bows, tumbling among yellow stars" width="100%">
</p>

<p align="center">
  <img src="docs/images/tuli-avatar.png" alt="Tuli, a white bunny with a red bow and glasses, giving a thumbs up" width="150">
</p>

<h1 align="center">Tuli</h1>

<p align="center">
  <b>The friendly Discord bot for our ISU community</b><br>
  Quotes, points, levels, a shop, daily questions and trivia, scam protection, and ISU news.
</p>

<p align="center"><sub>Artwork by <a href="https://www.linkedin.com/in/cathybui/">Cathy Bui</a></sub></p>

<p align="center">
  <a href="https://github.com/ethanpam/Tuli/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/ethanpam/Tuli/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <img alt="Node 22.13+" src="https://img.shields.io/badge/node-22.13%2B-339933?logo=node.js&logoColor=white">
  <img alt="discord.js v14" src="https://img.shields.io/badge/discord.js-v14-5865F2?logo=discord&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white">
  <img alt="SQLite" src="https://img.shields.io/badge/database-SQLite-003B57?logo=sqlite&logoColor=white">
</p>

<p align="center">
  <img src="docs/images/chat.gif" alt="Alex asks Tuli what ASU is about; she explains, checks Alex's daily points, and comforts them about not knowing anyone" width="640">
</p>

---

## Contents

1. [What Tuli does](#what-tuli-does)
2. [Get started](#get-started): create the bot, run it, invite it
3. [Set up your server](#set-up-your-server)
4. [Feature guides](#feature-guides): [Chat with Tuli](#-chat-with-tuli) · [Events](#-events) · [Quotes](#-quotes) · [Points](#-points) · [Levels](#-levels) · [Shop](#%EF%B8%8F-shop) · [Questions](#-questions-and-trivia) · [Scam protection](#%EF%B8%8F-scam-protection) · [Feeds](#-isu-news-feeds)
5. [Command reference](#command-reference)
6. [Keeping Tuli online](#keeping-tuli-online)
7. [Troubleshooting](#troubleshooting)
8. [For developers](#for-developers)
9. [Contributing](#contributing)
10. [License](#license)

---

## What Tuli does

|                  | For members                                                      | For staff                                                       |
| ---------------- | ---------------------------------------------------------------- | --------------------------------------------------------------- |
| 🐰 **Chat**      | Talk to Tuli like a friend: about the group, events, your points | Tell Tuli about your group and shape its personality            |
| 📅 **Events**    | See what's on now and what's next                                | Put GBMs and socials on the calendar                            |
| 💬 **Quotes**    | Save funny moments and pull up a random one                      | Remove any quote                                                |
| 🪙 **Points**    | Daily rewards with streaks, send points to friends               | Reward people, e.g. for coming to a GBM                         |
| 🏆 **Levels**    | Earn XP by chatting, level up, climb the leaderboard             | Hand out roles at certain levels                                |
| 🛍️ **Shop**      | Spend points on roles and prizes                                 | Sell roles (automatic) or prizes you deliver, like trivia hints |
| ❓ **Questions** | Answer the question of the day, play trivia, vote in polls       | Queue questions and choose when they post                       |
| 🛡️ **Safety**    | Scams get cleaned up automatically                               | Decide if a scammer is kicked; warnings and purge               |
| 📰 **Feeds**     | ISU news and opportunities posted in a channel                   | Follow any website's RSS feed, filtered by keywords             |

Type **`/tuli`** in Discord any time to see every command you can use. Each one is clickable:

<p align="center"><img src="docs/images/help.png" alt="The /tuli command listing every command" width="620"></p>

> [!NOTE]
> The pictures in this guide are drawn from Tuli's real code: a script runs each command against a pretend server and draws what Tuli sends, the way Discord shows it. See [Updating the pictures](#updating-the-pictures).

---

## Get started

Setting Tuli up takes about 15 minutes. You'll need:

- A computer with [Node.js 22.13 or newer](https://nodejs.org) (check with `node --version`)
- A Discord server where you have **Manage Server** permission. Make a private test server first if you can.

### Step 1: Create the bot on Discord

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**. Name it `Tuli`.
2. In the **Installation** tab:
   - Set **Install Link** to **None**, then **Save**. Discord won't let you make the bot private until you do this.
   - Under **Installation Contexts**, uncheck **User Install** and keep **Guild Install** checked.
3. In the **Bot** tab:
   - Click **Reset Token** and copy the token. **Treat it like a password.** Anyone who has it can control your bot.
   - Turn off **Public Bot**, so only you can add Tuli to servers.
   - Under **Privileged Gateway Intents**, turn on **Message Content Intent**. Scam protection needs it to read messages.
   - Give Tuli its look: upload [`docs/images/tuli-avatar.png`](docs/images/tuli-avatar.png) (zoomed in on Tuli's face) as the **Icon** and [`assets/banner.png`](assets/banner.png) as the **Banner**. The full-size artwork is in [`assets/`](assets).

### Step 2: Download and run Tuli

```sh
git clone https://github.com/ethanpam/Tuli.git
cd Tuli
npm install
cp .env.example .env     # then open .env and paste your token after DISCORD_TOKEN=
npm run dev
```

You should see:

```text
Logged in as Tuli#1234 (in 0 servers)
Invite link: https://discord.com/oauth2/authorize?client_id=...
Registered 11 commands
```

`npm run dev` restarts Tuli whenever you change a file. Leave it running.

**Optional: let people chat with Tuli.** Get a free Gemini API key at [Google AI Studio](https://aistudio.google.com/apikey), add `GEMINI_API_KEY=your-key` to `.env`, and restart Tuli. Then turn chat on in your server (see [Chat with Tuli](#-chat-with-tuli)).

### Step 3: Invite Tuli to your server

Open the **Invite link** from the terminal, pick your server, and click **Authorize**. The link asks for every permission Tuli needs. If you add features later, open it again to update them.

### Step 4: Say hi

Mention Tuli in any channel. If it answers, you're connected:

<p align="center"><img src="docs/images/greet.png" alt="Alex says @Tuli hi and Tuli replies" width="620"></p>

> [!TIP]
> If Tuli's commands don't show up when you type `/`, reload Discord with <kbd>Ctrl</kbd>+<kbd>R</kbd> (<kbd>Cmd</kbd>+<kbd>R</kbd> on Mac).

---

## Set up your server

Do these once, in order. Everything here is under **`/admin`**, which only people with **Manage Server** can see.

- [ ] **Move Tuli's role up.** In **Server Settings → Roles**, drag **Tuli** above your members' roles and above any role Tuli should hand out.
- [ ] **Pick a staff channel:** `/admin setup log-channel channel:#staff-log`. Scam reports, shop orders and question suggestions arrive there.
- [ ] **Set your timezone** if you're not on Central time: `/admin setup timezone`. Daily rewards reset and questions post in this timezone.
- [ ] **Check everything:** `/admin setup overview`. If Tuli is missing a permission, click **Update Tuli's permissions**.

> [!IMPORTANT]
> Discord only lets a bot time out or kick members, and give roles, that sit **below** its own role. This is the most common reason for "Tuli couldn't give the role".

<p align="center"><img src="docs/images/setup.png" alt="The /admin setup overview showing every feature's settings and a permissions check" width="620"></p>

Then turn on the features you want. Each guide below explains how.

---

## Feature guides

### 🐰 Chat with Tuli

Mention Tuli and just talk. She knows about your group and what's coming up, and she can check things for you (your points, level, today's question, the shop) or even claim your daily points.

<p align="center"><img src="docs/images/chat.gif" alt="A conversation with Tuli: she welcomes a new member, checks their daily points, and comforts them about not knowing anyone" width="620"></p>

**Turn it on**

1. Get a free API key at [Google AI Studio](https://aistudio.google.com/apikey), put it in `.env` as `GEMINI_API_KEY=your-key`, and restart Tuli.
2. `/admin ai enable`. Add `channel:#hangout` to keep chatting in one channel.
3. `/admin ai about`. A form opens: write what Tuli should know, such as what ASU is, when and where GBMs happen, who the officers are, links, and inside jokes. The more you write, the better its answers.
4. Try it privately: `/admin ai test message:what's ASU about?`

**How members use it**

- **Mention her** with anything: `@Tuli when's the next GBM?`
- **Keep going with `@Tuli`.** She remembers the last 20 messages to and from her in that channel, for up to 6 hours. To pick an older conversation back up, reply to one of its messages.
- **Ask her to do things:** "what level am I?", "claim my daily", "give me a quote from Sam", "what's in the shop?", "where do I post food pics?". She only acts for the person talking to her, and she can't do anything staff-only.

**Who she is.** Tuli is a small, very expressive bunny who takes small things very seriously. Stories about a rabbit on the moon are told all over Asia, and she's one of those rabbits. During the Mid-Autumn Festival she leaned over the edge to see what smelled so good down here, and fell for four days.

|                 |                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------- |
| **Birthday**    | September 29, 2026, the day she landed in Ames (and the day of her first line of code)       |
| **Height**      | Three boba cups, five with the ears                                                          |
| **Bow**         | The ribbon from the first mooncake anyone shared with her                                    |
| **Thumbs-up**   | The first thing she understood on Earth, so now she gives everyone one                       |
| **Glasses**     | Earth is blurry up close when you've only seen it from the moon                              |
| **Loves**       | Mochi, boba with extra pearls, sunny naps, group photos                                      |
| **Scared of**   | Thunder, geese, 8 a.m. classes                                                               |
| **Sounds like** | "honk!" (bunnies really do that when they're excited), "eep", "hmph", "ehehe" and some "uwu" |
| **Dream**       | One photo with everybody in it                                                               |

**Change her personality** with `/admin ai personality`. A form opens with the current one, and clearing it goes back to the default. A server with its own version keeps it when the default changes. Whatever you write, she's also told to:

- Answer real questions first, then be cute.
- Only state facts you've given her, and say so when she doesn't know.
- Be everyone's friend and nobody's girlfriend, and keep it PG-13.
- Let people leave happily, with no guilt trips.
- Say she's a bot when someone sincerely asks.
- Drop the act if someone might be in danger, and point them to 988, the US crisis line.

AI can still slip, so treat these as strong habits, not promises. One thing is certain: her replies can't ping anyone.

**What she knows:** your `/admin ai about` text, the next 5 events on the calendar, today's date and time, the channels that person can see, and the commands members can use, which she links so they're clickable.

> [!WARNING]
> **Read the free tier's rules before turning chat on.**
>
> - With a free Gemini key, Google uses what people send Tuli, and Tuli's replies, to improve its products, and human reviewers may read them.
> - Google's terms require users to be 18 or older, and don't allow apps likely to be used by people under 18. Don't turn chat on if your server may have members under 18.
> - Let your members know. Tuli mentions Google in `/tuli`. She sends Google what people say to her, with their display names, along with the recent chat with her in that channel and the messages above in the same reply chain. So if Alex replies to Sam's message and mentions Tuli, Sam's message is sent too. She also sends what she looks up to answer, like the leaderboard, a saved quote or the channel list. She never sends the rest of the chat.

**Limits:** to stay within the free tier, each person can message Tuli once every 5 seconds (extra messages get a ⏳), and each server gets up to 400 replies a day. Google's own limits for your key are shown in [AI Studio](https://aistudio.google.com). When Gemini is busy, Tuli says so instead of breaking. The default model is `gemini-3.5-flash-lite`; set `GEMINI_MODEL` in `.env` to use another, such as `gemini-3.8-flash`.

> [!NOTE]
> Tuli's replies in the picture came from the real Gemini and were played back to draw it. Yours will vary.

### 📅 Events

Put GBMs and socials on Tuli's calendar. `/events` shows the event that's on now, or the next one, with all its details, and lists the ones after it. Tuli also uses the calendar when people ask what's coming up.

<p align="center"><img src="docs/images/events.png" alt="/events shows the next event, GBM #4 Mooncake Night, in full, then a boba social and a Halloween GBM" width="620"></p>

```text
/admin events add title:GBM #4: Mooncake Night date:10/8 time:6:30 PM location:MU Great Hall description:Mooncakes, lanterns and trivia! link:https://forms.gle/...
/admin events remove event:GBM #4
```

- **Dates** can be written as `10/8`, `10/8/2026` or `2026-10-08`.
- **Times** can be written as `6:30 PM`, `6pm` or `18:30`, in your server's timezone.
- Only one event runs at a time: an event is over 3 hours after it starts, or as soon as the next one starts.
- Everyone sees the times in their own timezone.

### 💬 Quotes

Save the funny things people say, then bring them back later.

<p align="center"><img src="docs/images/quote-save.png" alt="Alex saves Sam's message as a quote" width="620"></p>

**How to use it**

- **Save a message:** right-click it (long-press on mobile) → **Apps** → **Save as quote**. The quote links back to the original message.
- **Save something said out loud:** `/quote add text:"..." by:@someone`
- **Share one:** `/quote random`, or `/quote random by:@someone`
- **Browse all of them:** `/quote list`, 10 per page. Only you see the list, so browsing doesn't flood the channel.

<p align="center"><img src="docs/images/quote-list.png" alt="The /quote list directory with page buttons" width="620"></p>

**Good to know:** quotes are numbered per server (#1, #2...). Tuli won't save the same thing from the same person twice, ignoring capitalization, spacing and quote marks. A quote can be deleted with `/quote delete` by the person who saved it, the person quoted, or a moderator.

### 🪙 Points

Points are the server's currency. Members earn them by showing up, and spend them in the [shop](#%EF%B8%8F-shop).

<p align="center"><img src="docs/images/points.png" alt="/points daily with a 4-day streak, and /points balance" width="620"></p>

| How to earn                                                            | Points                                            |
| ---------------------------------------------------------------------- | ------------------------------------------------- |
| `/points daily` (once a day, in your timezone)                         | 50, then 10 more for each day in a row, up to 100 |
| Reaching a new level                                                   | 20 × the level (level 5 → 100)                    |
| Answering a question (first answer, poll vote, or right trivia answer) | 10                                                |
| Staff: `/admin points give member amount reason`                       | Any amount                                        |

Members can send points to each other with `/points pay`, and see every change and its reason with `/points history`. Staff can see anyone's history with `/admin points history`. Balances always add up, because every change is recorded and purchases happen all-or-nothing.

> [!TIP]
> Reward GBM attendance: `/admin points give member:@Alex amount:50 reason:Came to the October GBM`. The member gets a shout-out, and it's logged in your staff channel.

### 🏆 Levels

Chatting earns XP. Levels come with bonus points, and optionally roles.

<p align="center"><img src="docs/images/level-up.png" alt="Alex reaches level 5, earning 100 points and the Regular role" width="620"></p>

<table>
  <tr>
    <td width="50%"><img src="docs/images/rank.png" alt="/rank card with a progress bar"></td>
    <td width="50%"><img src="docs/images/leaderboard.png" alt="/leaderboard with medals for the top three"></td>
  </tr>
  <tr>
    <td align="center"><code>/rank</code></td>
    <td align="center"><code>/leaderboard</code></td>
  </tr>
</table>

- Each message earns **15–25 XP**, at most **once a minute**, so spamming doesn't help.
- Levels follow the same curve as MEE6 (100 XP for level 1, then 155, 220, 295...), so you can carry levels over with `/admin levels set`.
- **Reward roles:** `/admin levels reward level:5 role:@Regular`. People already past level 5 get the role right away. Members keep every reward role they earn.
- **Announcements:** `/admin levels announcements` posts them where they happen (the default), in one channel, or not at all.

### 🛍️ Shop

Members spend points on things you offer. There are two kinds of items:

- **Roles**, handed out automatically, like a "Trivia Champ" role.
- **Prizes staff deliver**, like trivia hints, stickers, or picking the next GBM snack.

<p align="center"><img src="docs/images/shop.gif" alt="Alex opens the shop, picks the Trivia hint, and buys it" width="620"></p>

**Add items:**

```text
/admin shop add name:Trivia hint price:150 description:One hint during the next GBM trivia round
/admin shop add name:Trivia Champ role price:500 role:@Trivia Champ
/admin shop add name:ISU sticker pack price:250 stock:12
```

When someone buys a prize, an order card appears in your staff channel. Click **Mark delivered** once you've handed it over, or **Refund** to give their points back. Either way, the member gets a DM.

<p align="center"><img src="docs/images/shop-order.png" alt="A shop order in the staff log with Mark delivered and Refund buttons" width="620"></p>

```mermaid
sequenceDiagram
    actor M as Member
    participant T as Tuli
    actor S as Staff
    M->>T: /shop → pick an item → Buy
    T->>T: Take the points and record the order
    alt Role item
        T->>M: Give the role right away
    else Prize
        T->>S: Order card in the staff channel
        S->>T: Mark delivered (or Refund)
        T->>M: DM: delivered (or points returned)
    end
```

> [!NOTE]
> Tuli won't sell roles with staff powers (like Administrator or Manage Messages), so nobody can buy their way into moderation. If Tuli can't give a role someone bought, it refunds them and tells your staff channel why.

### ❓ Questions and trivia

Tuli posts a question on a schedule. You choose the kind:

| Kind                | Add it with                      | How people answer              | Points                                           |
| ------------------- | -------------------------------- | ------------------------------ | ------------------------------------------------ |
| **Open question**   | `/admin questions add`           | In the question's thread       | 10 for their first answer                        |
| **Multiple choice** | `/admin questions add-choice`    | Buttons (A–E); answers lock in | 10 for the right answer, paid when it's revealed |
| **Poll**            | `add-choice`, with no `answer`   | Buttons                        | 10 for voting                                    |
| **True/false**      | `/admin questions add-truefalse` | True / False buttons           | 10 for the right answer, paid when it's revealed |

<table>
  <tr>
    <td width="50%"><img src="docs/images/question-open.png" alt="An open question with an answer thread"></td>
    <td width="50%"><img src="docs/images/question-truefalse.png" alt="A true/false question with buttons"></td>
  </tr>
  <tr>
    <td align="center">Open question with its answer thread</td>
    <td align="center">True/false</td>
  </tr>
</table>

<p align="center"><img src="docs/images/trivia.gif" alt="A trivia question: Alex clicks an answer and locks it in, then the results are revealed with the right answer marked" width="620"></p>

**Set it up:**

1. Add a few questions:
   ```text
   /admin questions add question:What's your go-to study spot on campus, and why?
   /admin questions add-choice question:What is the name of Iowa State's mascot? choice-a:Herky choice-b:Cy choice-c:Goldy choice-d:Sparky answer:B
   /admin questions add-truefalse statement:The Campanile has 50 bells. answer:True
   ```
2. Pick when and where: `/admin questions schedule channel:#question-of-the-day frequency:Every day hour:9 AM ping:@QOTD`
3. Check what's coming up with `/admin questions queue`. Questions post oldest first.

**When the answer is revealed:** buttons stay open until the next question posts, or until you run `/admin questions close`. Then the post shows how everyone voted, marks the right answer, and Tuli announces it:

<p align="center"><img src="docs/images/question-results.png" alt="Trivia results: a bar per choice, the right answer marked, and an announcement" width="620"></p>

The right answer stays hidden until then, so nobody can pass it around.

> [!TIP]
> **Trivia night at a GBM:** queue your questions ahead of time. During the meeting, run `/admin questions post-now` to show the next one. Give people a minute, then run `/admin questions close` to reveal the answer. Repeat for each round.

Members can suggest questions with `/question suggest` (up to 3 waiting per person). Suggestions arrive in your staff channel with **Add to queue** / **Reject** buttons. If Tuli was offline when a question was due, it posts once when it's back, not once per missed day, and it warns staff when the queue is almost empty.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Suggested: /question suggest
    Suggested --> Queued: Staff approve
    Suggested --> [*]: Staff reject
    [*] --> Queued: /admin questions add…
    Queued --> Posted: On schedule, or post-now
    Posted --> Closed: Next question posts, or /admin questions close
    Closed --> [*]
```

### 🛡️ Scam protection

Hacked accounts love student servers: "free Nitro" links, fake Steam sites, and "I'm giving away my MacBook, DM me". Tuli catches them automatically.

<p align="center"><img src="docs/images/scam.gif" alt="A scam message appears in #general, disappears, and a case for staff shows up in #staff-log" width="620"></p>

```mermaid
flowchart LR
    A[New message] --> B{From a moderator?}
    B -- Yes --> OK[Leave it alone]
    B -- No --> C{Known scam?}
    C -- No --> E{Giveaway bait?}
    E -- No --> OK
    E -- Yes --> F[Flag for staff]
    C -- Yes --> D["Delete, time out,<br/>DM the sender"]
    D --> S["Staff kick them,<br/>remove the timeout,<br/>or dismiss the case"]
```

**Known scams**, which Tuli deletes right away:

- links to fake Discord or Steam sites (`dlscord.gift`, `steamcommunlty.com`...)
- links that say Discord or Steam but go somewhere else, like `[steamcommunity.com/gift](https://...)`
- "free Nitro" or Steam gift bait with a link
- `@everyone` with a link, from someone who can't ping everyone
- the same message posted in 3+ channels within a minute, which is how hacked accounts spread

**Giveaway bait** ("giving away my MacBook / selling tickets, DM me") is only flagged, with **Delete & time out** and **Looks fine** buttons, because real students post things like that too.

<table>
  <tr>
    <td width="50%"><img src="docs/images/scam-report.png" alt="Scam case in the staff log with Kick, Remove timeout and Dismiss buttons"></td>
    <td width="50%"><img src="docs/images/scam-dm.png" alt="The DM Tuli sends: your account may be hacked"></td>
  </tr>
  <tr>
    <td align="center">What staff see</td>
    <td align="center">What the sender gets</td>
  </tr>
</table>

When Tuli times someone out, it posts the case in your staff channel: who it was, what they posted (pictures are blurred), every channel it was in, and why. **Nobody is kicked automatically.** A staff member decides:

- **Kick** removes them from the server. It asks you to confirm first, so a misclick can't kick anyone, and only staff with Discord's **Kick Members** permission can use it.
- **Remove timeout** lets them talk again right away, for when Tuli got it wrong.
- **Dismiss** closes the case and lets the timeout run out.

Good to know:

- Change the timeout (or turn protection off) with `/admin protection configure`. The default is on, with a 1-day timeout.
- Test a message without posting it: `/admin protection test message:free nitro https://dlscord.gift/x`
- Moderators (anyone with **Manage Messages**) are never checked.

Moderators also get **`/mod warn`** (the member gets a DM, and it's kept on record), **`/mod warnings`**, **`/mod unwarn`** and **`/mod purge`** (bulk-delete recent messages, optionally from one person).

### 📰 ISU news feeds

Tuli follows websites' RSS feeds and posts new items in a channel. It's good for ISU news, events and opportunities.

<p align="center"><img src="docs/images/feed.png" alt="ISU News posts shared in #campus-news" width="620"></p>

```text
/admin feeds add url:https://www.news.iastate.edu/rss.xml channel:#campus-news
/admin feeds add url:https://news.engineering.iastate.edu/feed/ channel:#opportunities keywords:internship, scholarship, research, hiring
```

| Feed                    | Link                                         |
| ----------------------- | -------------------------------------------- |
| ISU News                | `https://www.news.iastate.edu/rss.xml`       |
| Inside Iowa State       | `https://www.inside.iastate.edu/rss.xml`     |
| Iowa State Daily        | `https://iowastatedaily.com/feed/`           |
| Engineering News        | `https://news.engineering.iastate.edu/feed/` |
| Liberal Arts & Sciences | `https://www.las.iastate.edu/feed/`          |

Tuli checks every 10 minutes and posts at most 5 items at a time. When you add a feed, only posts from then on are shared, so the channel isn't flooded with old news. Use `/admin feeds preview` to see how a feed's posts will look. If a feed breaks, your staff channel hears about it once. Other sites: WordPress sites usually have a feed at `/feed/`, and Drupal sites at `/rss.xml`.

---

## Command reference

<details open>
<summary><b>Everyone</b></summary>

| Command                                              | What it does                                |
| ---------------------------------------------------- | ------------------------------------------- |
| `/tuli`                                              | See everything Tuli can do                  |
| `@Tuli` + a message                                  | Chat with Tuli (once staff turn chat on)    |
| `/events`                                            | See what's coming up                        |
| `/quote add` · `random` · `list` · `show` · `delete` | Save, share and browse quotes               |
| Right-click a message → Apps → **Save as quote**     | Save that message as a quote                |
| `/points balance` · `daily` · `pay` · `history`      | Check, earn and send points                 |
| `/rank [member]`                                     | Level, XP progress, rank and message count  |
| `/leaderboard [board]`                               | Top members by level or points              |
| `/shop`                                              | Browse and buy, and check your orders       |
| `/question today` · `suggest`                        | Jump to the latest question, or suggest one |

</details>

<details>
<summary><b>Moderators</b> (Moderate Members permission)</summary>

| Command                      | What it does                                         |
| ---------------------------- | ---------------------------------------------------- |
| `/mod warn member reason`    | Warn someone; they get a DM, and it's kept on record |
| `/mod warnings member`       | See someone's warnings                               |
| `/mod unwarn id`             | Remove a warning                                     |
| `/mod purge amount [member]` | Bulk-delete recent messages in this channel          |

</details>

<details>
<summary><b>Admins</b> (Manage Server permission)</summary>

| Command                                                                      | What it does                                           |
| ---------------------------------------------------------------------------- | ------------------------------------------------------ |
| `/admin setup overview` · `log-channel` · `timezone`                         | Check setup and permissions; staff channel; timezone   |
| `/admin points give` · `take` · `history`                                    | Adjust points with a reason; see anyone's history      |
| `/admin levels reward` · `remove-reward` · `rewards`                         | Roles given at certain levels                          |
| `/admin levels announcements` · `set`                                        | Where level-ups are announced; set someone's level     |
| `/admin shop add` · `edit` · `remove` · `orders`                             | Manage items, prices, stock and orders                 |
| `/admin questions schedule` · `pause` · `post-now` · `close`                 | When questions post; post or reveal right away         |
| `/admin questions add` · `add-choice` · `add-truefalse` · `queue` · `remove` | Manage the question queue                              |
| `/admin protection configure` · `test`                                       | Scam protection settings, or test a message            |
| `/admin feeds add` · `list` · `remove` · `preview`                           | Follow websites' RSS feeds                             |
| `/admin ai status` · `enable` · `disable` · `test`                           | Turn chatting with Tuli on or off, or try it privately |
| `/admin ai about` · `personality`                                            | What Tuli knows about your group, and how she talks    |
| `/admin events add` · `remove`                                               | Put events on the calendar                             |

Server owners can change who may use `/admin` or `/mod` in **Server Settings → Integrations → Tuli**.

</details>

---

## Keeping Tuli online

Tuli is only online while it's running. On a laptop, that stops when the laptop sleeps. To keep it up around the clock, run it on something that's always on.

**An always-on computer** (a Raspberry Pi, an old laptop, or a small VPS):

```sh
git clone https://github.com/ethanpam/Tuli.git && cd Tuli
npm ci --omit=dev
cp .env.example .env                  # then open .env and paste your token
npm install -g pm2
pm2 start npm --name tuli -- start    # keeps it running, restarts it if it crashes
pm2 startup                           # prints a command: copy it, paste it and run it
pm2 save                              # now Tuli starts again after a reboot
```

**A hosting service** (Railway, Fly.io, Render...):

1. Set the `DISCORD_TOKEN` environment variable (and `GEMINI_API_KEY` if you use chat). A `.env` file isn't needed.
2. Use `npm start` as the start command.
3. Attach a **persistent volume** and set `DATABASE_PATH` to a file on it, e.g. `/data/tuli.db`.

> [!WARNING]
> Without persistent storage, every redeploy wipes all points, quotes and levels. And run only **one** copy of Tuli at a time, or it will answer everything twice.

**Backups, or moving to another computer:** all of Tuli's data is in the `data` folder (or wherever `DATABASE_PATH` points). Stop Tuli, copy the **whole folder**, and start it again. Don't copy only `tuli.db`: until Tuli is stopped, its newest data is in the `tuli.db-wal` file next to it.

---

## Troubleshooting

<details>
<summary><b>Commands don't show up when I type <code>/</code></b></summary>

Reload Discord with <kbd>Ctrl</kbd>+<kbd>R</kbd> (<kbd>Cmd</kbd>+<kbd>R</kbd>). Check that the terminal said `Registered 11 commands`. If Tuli was invited without the `applications.commands` scope, open the invite link it prints and authorize again.

</details>

<details>
<summary><b>"Tuli couldn't give the role" / timeouts don't work</b></summary>

In **Server Settings → Roles**, drag Tuli's role above the role it's giving and above the members it moderates. `/admin setup overview` lists the roles that are affected.

</details>

<details>
<summary><b>The terminal says "Message Content Intent is turned off"</b></summary>

Tuli is running without scam detection. Go to the [Developer Portal](https://discord.com/developers/applications) → your app → **Bot** → turn on **Message Content Intent**, then restart Tuli.

</details>

<details>
<summary><b>"An invalid token was provided" or "Discord disconnected Tuli for good"</b></summary>

The token in `.env` is wrong or was reset. Get a new one from the **Bot** tab (**Reset Token**), paste it after `DISCORD_TOKEN=` with no quotes or spaces, and start Tuli again.

</details>

<details>
<summary><b>Questions aren't posting</b></summary>

Run `/admin setup overview`. The Questions section shows whether posting is paused, when the next question is due, whether the queue is empty, and whether Tuli is missing permissions in the channel.

</details>

<details>
<summary><b>Tuli answers everything twice</b></summary>

Two copies are running with the same token, for example on your laptop and on a server. Stop one.

</details>

<details>
<summary><b>Tuli doesn't answer when I mention it, or just says hi</b></summary>

Run `/admin ai status`. Chat needs a `GEMINI_API_KEY` in `.env` (restart Tuli after adding it) and needs to be turned on with `/admin ai enable`. If it's limited to one channel, Tuli points people there. A bare `@Tuli` with nothing else always just gets a hello, and replies only count as chat when they reply to one of Tuli's chat messages, not its question or level-up posts.

</details>

<details>
<summary><b>Tuli says "my brain needs a sec"</b></summary>

Gemini's free tier ran out of requests for now. It resets on its own; check your limits in [AI Studio](https://aistudio.google.com). If it happens a lot, try a model with higher limits by setting `GEMINI_MODEL` in `.env`.

</details>

<details>
<summary><b>Tuli is offline</b></summary>

It's only online while `npm run dev` or `npm start` is running. See [Keeping Tuli online](#keeping-tuli-online).

</details>

---

## For developers

### How it fits together

```mermaid
flowchart LR
    D((Discord)) -- "commands, clicks, messages" --> R[router.ts]
    R --> F["Features<br/>quotes · points · levels · shop<br/>questions · moderation · feeds"]
    F --> DB[("SQLite<br/>data/tuli.db")]
    F -- replies and posts --> D
    T["Timers<br/>question schedule · feed checks"] --> F
```

Every part of Tuli is a **feature**: one folder in `src/features/` that declares its commands, buttons, `/admin` subcommands, the permissions it needs, and its lines in `/admin setup overview`. The router sends each interaction to the right feature. Staff-only subcommands from every feature are gathered into `/admin`.

```text
src/
  index.ts          Connects to Discord and starts everything
  router.ts         Sends each command, button and message to the right feature
  db.ts             The database and its migrations
  settings.ts       Per-server settings
  ui.ts             Colors, notices and pagination shared by every feature
  features/
    index.ts        The list of features
    <feature>/      store.ts (database) and index.ts (commands and screens)
test/               Tests, including end-to-end ones against a pretend Discord server
assets/             Tuli's artwork: profile picture and banner (full size)
docs/tools/         The script that draws this guide's pictures
```

### Commands

| Command               | What it does                                                 |
| --------------------- | ------------------------------------------------------------ |
| `npm run dev`         | Run with auto-restart on file save                           |
| `npm start`           | Run once                                                     |
| `npm run check`       | Typecheck, test and check formatting (run before committing) |
| `npm run format`      | Format the code                                              |
| `npm run docs:images` | Redraw the pictures in `docs/images`                         |

### Adding a feature

1. Create `src/features/<name>/index.ts` exporting a `Feature` (see `src/types.ts`).
2. Add it to the list in `src/features/index.ts`. Its commands, buttons, `/admin` subcommands, permissions and overview lines are picked up automatically.
3. Add database tables as a **new entry at the end** of the migrations list in `src/db.ts`. Never edit an entry that has already run: running bots apply migrations as soon as they start.
4. Add tests in `test/`. `test/support/fake-discord.ts` lets a test run real commands and clicks end to end.

### Updating the pictures

The pictures in `docs/images` come from `npm run docs:images`. It makes README-sized copies of Tuli's artwork in `assets/`: the banner, and a round avatar zoomed in on Tuli's face, which is also Tuli's avatar in the screenshots. The crop is set by `face` in `docs/tools/render.ts`. For the screenshots, it runs Tuli's real commands against an example server (`docs/tools/scenes.ts`), draws each channel the way Discord's dark theme shows it, and saves PNGs and GIFs with Chrome. It needs Google Chrome installed; set `CHROME_PATH` if Chrome isn't in the usual place. Run it after changing how anything looks, and commit the new images.

---

## Contributing

Want to help build Tuli, or just have a question? If you're in our Discord server, ask there. Otherwise, [open an issue](https://github.com/ethanpam/Tuli/issues/new/choose). [CONTRIBUTING.md](CONTRIBUTING.md) walks through making a change, and you don't need a Discord bot to get started.

## License

Tuli's code is under the [MIT License](LICENSE), so you can use it, change it and run your own copy. Tuli's artwork isn't included: please ask before using the pictures in `assets/` and `docs/images/` for anything other than running or working on Tuli.
