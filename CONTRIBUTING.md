# Contributing to Tuli

Anyone can help, and it doesn't have to be code. Bug reports, ideas and README fixes count too. It's fine if this is your first pull request.

## Questions and ideas

- **In our Discord server?** Ask Ethan there. No question is too small.
- **Not in the server?** [Open an issue](https://github.com/ethanpam/Tuli/issues/new/choose).
- **Found a bug or have an idea?** Mention it on Discord if you like, but open an issue too so it doesn't get lost in chat.
- **Found a security problem?** Report it privately. See [SECURITY.md](SECURITY.md).

Be kind, here and on Discord.

## Making a change

For anything bigger than a small fix, ask first on Discord or in an issue, so you don't spend a weekend on something that won't fit.

You need [Node.js 22.13 or newer](https://nodejs.org) and [Git](https://git-scm.com). Windows, Mac and Linux all work.

1. Click **Fork** at the top of the [GitHub page](https://github.com/ethanpam/Tuli) to get your own copy, then download it:

   ```sh
   git clone https://github.com/YOUR-USERNAME/Tuli.git
   cd Tuli
   npm install
   ```

2. Make a branch for your change:

   ```sh
   git switch -c my-change
   ```

3. Make the change, then check it:

   ```sh
   npm run format
   npm run check
   ```

   You don't need a Discord bot for this. The tests run Tuli against a pretend server.

4. Commit and push it, then open a pull request to `main`:

   ```sh
   git add .
   git commit -m "Say what changed"
   git push -u origin my-change
   ```

GitHub runs the same checks on your pull request. On your first one, they wait until Ethan approves them. Then Ethan reviews the change and merges it.

### Trying it in Discord

Make your own bot and a private test server by following [Get started](README.md#get-started). You never need the real Tuli's token. Keep your own token in `.env`, which Git ignores, and never paste it into an issue, a pull request or Discord.

### Good to know

- [For developers](README.md#for-developers) explains how the code fits together and how to add a feature.
- **Database changes** go in a new entry at the end of `migrations` in `src/db.ts`. Editing an old entry breaks bots that already ran it.
- **If you change how something looks**, run `npm run docs:images` to redraw the README's pictures. It needs Google Chrome. If you can't run it, say so in the pull request.
- **There's one long-lived branch, `main`**, and it should always work. Start from it and send pull requests to it.

By contributing, you agree that your work is shared under the [MIT License](LICENSE).
