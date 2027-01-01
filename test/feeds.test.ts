import assert from "node:assert/strict";
import { test } from "node:test";
import { DiscordAPIError } from "discord.js";
import { checkFeed, fetchFeed, itemEmbed } from "../src/features/feeds/index.js";
import { FeedError, htmlToText, parseFeed } from "../src/features/feeds/parse.js";
import { addFeed, keywordList, markSeen, matchesKeywords, removeFeed, unseen } from "../src/features/feeds/store.js";
import { World } from "./support/fake-discord.js";

// Shaped like https://www.news.iastate.edu/rss.xml and a WordPress feed.
const rss = `<?xml version="1.0" encoding="utf-8"?>
<rss xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/" version="2.0">
<channel>
  <title>News Service</title>
  <item>
    <title>How AI is changing business</title>
    <link>https://www.news.iastate.edu/news/how-ai-changing-business</link>
    <description>A 2015 Iowa State graduate will share lessons he&#039;s learned &amp; more.</description>
    <pubDate>Mon, 21 Sep 2026 12:00:00 +0000</pubDate>
    <guid isPermaLink="false">2fa84e61-524e-4297-82b3-bce22790ba5a</guid>
  </item>
  <item>
    <title>Summer internship fair</title>
    <link>https://example.edu/fair</link>
    <description><![CDATA[<p>Meet <b>50 employers</b>.</p><p>Bring your résumé&hellip;</p>The post Summer internship fair appeared first on Career Services.]]></description>
    <content:encoded><![CDATA[<img src="https://example.edu/fair.jpg"> Full story]]></content:encoded>
    <pubDate>Tue, 22 Sep 2026 15:30:00 +0000</pubDate>
  </item>
  <item>
    <title>With an enclosure image</title>
    <link>https://example.edu/photo</link>
    <enclosure url="https://example.edu/photo.png" type="image/png" length="1"/>
  </item>
</channel>
</rss>`;

const atom = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Release notes</title>
  <entry>
    <id>tag:github.com,2008:1</id>
    <title>v2.0</title>
    <link rel="related" href="https://example.com/related"/>
    <link rel="alternate" type="text/html" href="https://example.com/v2"/>
    <updated>2026-07-19T15:59:47Z</updated>
    <content type="html">&lt;h2&gt;Bug fixes&lt;/h2&gt;&lt;p&gt;Faster&lt;/p&gt;</content>
  </entry>
</feed>`;

const rdf = `<?xml version="1.0"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel><title>Old school</title></channel>
  <item><title>Hello</title><link>https://example.org/hello</link><dc:date>2026-01-02T03:04:05Z</dc:date></item>
</rdf:RDF>`;

test("parses RSS 2.0 like ISU News and WordPress feeds", () => {
  const feed = parseFeed(rss);
  assert.equal(feed.title, "News Service");
  const [news, fair, photo] = feed.items;
  assert.deepEqual(news, {
    key: "2fa84e61-524e-4297-82b3-bce22790ba5a",
    title: "How AI is changing business",
    link: "https://www.news.iastate.edu/news/how-ai-changing-business",
    summary: "A 2015 Iowa State graduate will share lessons he's learned & more.",
    publishedAt: Date.parse("2026-09-21T12:00:00Z"),
    imageUrl: null,
  });
  assert.equal(fair?.key, "https://example.edu/fair", "falls back to the link when there's no guid");
  assert.equal(fair?.summary, "Meet 50 employers.\nBring your résumé…", "HTML stripped, WordPress footer removed");
  assert.equal(fair?.imageUrl, "https://example.edu/fair.jpg");
  assert.equal(photo?.imageUrl, "https://example.edu/photo.png");
  assert.equal(photo?.publishedAt, null);
});

test("parses Atom and RSS 1.0", () => {
  const [release] = parseFeed(atom).items;
  assert.equal(release?.link, "https://example.com/v2", "uses the alternate link");
  assert.equal(release?.summary, "Bug fixes\nFaster");
  assert.equal(release?.publishedAt, Date.parse("2026-07-19T15:59:47Z"));
  const old = parseFeed(rdf);
  assert.deepEqual(
    [old.title, old.items[0]?.title, old.items[0]?.publishedAt],
    ["Old school", "Hello", Date.parse("2026-01-02T03:04:05Z")],
  );
});

test("rejects things that aren't feeds", () => {
  assert.throws(() => parseFeed("<!DOCTYPE html><html><body>Hi</body></html>"), FeedError);
  assert.throws(() => parseFeed("not xml at all <<<"), FeedError);
});

test("htmlToText decodes entities", () => {
  assert.equal(htmlToText("Tom &amp; Jerry&#8217;s &#x1F600; &nbsp;<br>line"), "Tom & Jerry’s 😀 \nline");
  assert.equal(htmlToText("hi &#99999999999; there"), "hi &#99999999999; there", "nonsense codes are left alone");
});

test("odd titles and links still make a post Discord accepts", () => {
  const [item] = parseFeed(`<rss><channel><title>T</title><item><title>1.10</title><link>/story/1</link>
    <description><![CDATA[<img src="https://img.example/a.jpg?w=300&amp;sig=x">]]></description></item></channel></rss>`).items;
  const feed = { title: "News", url: "https://news.example/rss.xml" };
  const post = itemEmbed(feed, item!).toJSON();
  assert.equal(post.title, "1.10", "not turned into the number 1.1");
  assert.equal(post.url, "https://news.example/story/1");
  assert.equal(post.image?.url, "https://img.example/a.jpg?w=300&sig=x");

  for (const link of ["http://exa mple.com/a b", "javascript:alert(1)", `https://x.example/${"y".repeat(2100)}`]) {
    const broken = itemEmbed(feed, { ...item!, link, imageUrl: link }).toJSON(); // throws if Discord wouldn't take it
    assert.deepEqual([broken.url, broken.image], [undefined, undefined], link.slice(0, 40));
  }
});

test("only public http(s) feeds are allowed", async () => {
  for (const url of [
    "http://localhost/feed",
    "http://127.0.0.1/rss",
    "http://192.168.1.5/rss",
    "http://169.254.169.254/latest",
    "ftp://example.com/feed",
    "not a url",
  ]) {
    await assert.rejects(fetchFeed(url), FeedError, url);
  }
});

test("remembers which posts were shared, per feed", () => {
  const feed = addFeed("f1", { channelId: "c", url: "https://example.com/rss", title: "Example", keywords: "" });
  assert.throws(
    () => addFeed("f1", { channelId: "c", url: "https://example.com/rss", title: "Again", keywords: "" }),
    FeedError,
  );
  markSeen(feed.id, ["a", "b"]);
  assert.deepEqual(unseen(feed.id, ["a", "b", "c"]), ["c"]);
  removeFeed("f1", feed.id);
  const again = addFeed("f1", { channelId: "c", url: "https://example.com/rss", title: "Example", keywords: "" });
  assert.deepEqual(unseen(again.id, ["a"]), ["a"], "a removed feed's history is gone");
});

test("a check posts the newest items oldest first, skips one Discord refuses, and never repeats", async () => {
  const world = new World({ id: "tuli", name: "Tuli", color: "", avatar: "", bot: true }, "Test", []);
  world.addChannel({ id: "news", name: "news" });
  const channel = world.guild.channels.cache.get("news") as { send(payload: unknown): Promise<unknown> };
  const send = channel.send;
  channel.send = async (payload) => {
    if (JSON.stringify(payload).includes("News 4"))
      throw new DiscordAPIError({ code: 50035, message: "Invalid Form Body" }, 50035, 400, "POST", "", {});
    return send(payload);
  };
  const feed = addFeed(world.guild.id, { channelId: "news", url: "https://x.example/rss", title: "X", keywords: "" });
  const titles = () => world.messages.map((m) => m.embeds[0]?.title);
  const realFetch = globalThis.fetch;
  const logError = console.error;
  console.error = () => {};
  // No dates, and newest first like real feeds.
  const items = [7, 6, 5, 4, 3, 2, 1].map((n) => `<item><title>News ${n}</title></item>`).join("");
  globalThis.fetch = async () => new Response(`<rss><channel><title>X</title>${items}</channel></rss>`);
  try {
    await checkFeed(world.guild as never, feed);
    assert.deepEqual(titles(), ["News 3", "News 5", "News 6", "News 7"]);
    await checkFeed(world.guild as never, feed);
    assert.equal(world.messages.length, 4, "nothing is posted twice");
  } finally {
    globalThis.fetch = realFetch;
    console.error = logError;
  }
});

test("posts stay remembered for as long as they're in the feed", () => {
  const feed = addFeed("f3", { channelId: "c", url: "https://example.com/slow", title: "Slow", keywords: "" });
  const day = 24 * 60 * 60 * 1000;
  for (const daysAgo of [100, 50, 0]) markSeen(feed.id, ["pinned"], Date.now() - daysAgo * day);
  assert.deepEqual(unseen(feed.id, ["pinned"]), []);
});

test("old seen posts are forgotten after 90 days", () => {
  const feed = addFeed("f2", { channelId: "c", url: "https://example.com/old", title: "Old", keywords: "" });
  const longAgo = Date.now() - 100 * 24 * 60 * 60 * 1000;
  markSeen(feed.id, ["ancient"], longAgo);
  markSeen(feed.id, ["recent"]);
  assert.deepEqual(unseen(feed.id, ["ancient", "recent"]), ["ancient"]);
});

test("keyword filters", () => {
  assert.deepEqual(keywordList({ keywords: " Internship, ,SCHOLARSHIP " }), ["internship", "scholarship"]);
  const feed = { keywords: "internship, scholarship" };
  assert.ok(matchesKeywords(feed, "Summer INTERNSHIP fair", ""));
  assert.ok(matchesKeywords(feed, "News", "New scholarship for sophomores"));
  assert.ok(!matchesKeywords(feed, "Football recap", "We won"));
  assert.ok(matchesKeywords({ keywords: "" }, "Anything", ""), "no keywords = everything");
});
