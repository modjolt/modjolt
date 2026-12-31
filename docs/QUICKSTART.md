# Your first mod, step by step

[اردو](QUICKSTART.ur.md)

> **On a Mac:** ModJolt starts no browser for someone else's code there, so checks that drive a browser (Excalidraw's included) do not run. That does not stop you: after your approval the mod is added, marked **NOT CHECKED ON THIS MAC**. Start the app and try the feature; `modjolt remove <mod>` takes it out again. This guide's mod (HTTPie `--curl`) needs no browser, so its tests do run on a Mac. Who wants browser checks run too can set up ModJolt's optional Linux VM (`modjolt vm setup`): see [PLATFORMS.md](PLATFORMS.md).

This guide assumes you have never used git or ModJolt. You talk to Claude Code in plain words; it does the technical work, and it stops before anything from someone else runs, so that you can approve it yourself.

## What you need

- A Mac with Apple silicon (M1 or later). This release was tested on macOS 27 with Claude Code 2.1 and Node.js 22; other systems and agents are not part of this preview.
- **Claude Code**, installed and signed in. Check: open the Terminal app, type `claude` and press Return. If you see Claude Code's welcome screen, you are ready; type `/exit` to leave. Claude Code may have its own subscription or usage costs; ModJolt itself has none and needs no ModJolt account or API key.
- **Node.js 20, 22 or 24.** Check: in Terminal, `node --version`. If it is missing or older, install the LTS version from https://nodejs.org. Node 25 and newer are not supported in this preview: they no longer include Corepack, which some web apps (Excalidraw, for one) need. This guide's mod does not need Corepack.
- **git.** Check: `git --version`. If macOS offers to install the "command line developer tools", accept.
- About 100 MB free and a network connection for this guide. A large web app is a different size: one Excalidraw journey used about 8.5 GB. Chrome is only for browser checks of mods you make yourself.
- **Only for the CLI-only install: the GitHub command-line tool, signed in to any free GitHub account**, to verify that the release came from `github.com/modjolt/modjolt` (GitHub only checks attestations for signed-in users, even on public repositories). In Terminal: `brew install gh` (or see https://cli.github.com), then `gh auth login` and follow the prompts. No access to ModJolt's repositories is needed.

Plan on about a minute: on 2026-12-20, on an Apple silicon Mac, HTTPie was fetched and set up in seconds, and after the approval the mod was in place with its 3 tests green in 41 seconds. An Excalidraw mod is longer: it downloads and builds a large web app.

**Use a test setup for your first tries.** The customised app runs with your own rights, like any program you install. Best: a separate standard macOS user (System Settings → Users & Groups). At least: a browser profile you don't use for anything else, and only throwaway drawings. Web apps you run on your own computer at the same address (for example `localhost:3000`) share that browser's stored data. Undo puts the app's code back; it does not undo what the app saved.

## 1. Start Claude Code in a new folder

In Terminal:

```bash
mkdir -p ~/modjolt-trial && cd ~/modjolt-trial && claude
```

Then install ModJolt as a Claude Code plugin (recommended; once per machine). Type in Claude Code:

```text
/plugin install modjolt --marketplace modjolt/modjolt
```

The plugin brings ModJolt's skill and its `modjolt` command; nothing else to set up. If Node.js is missing or too old, Claude says so and what to install. (Installed it earlier from `modjolt/plugin`? That keeps working and brings the same plugin.)

## 2. Try a mod

Type in Claude Code:

```text
/modjolt:try
```

Claude Code asks your permission before it runs commands; read what it wants to run and allow it. It downloads HTTPie 3.2.4 into a new folder (normally `~/modjolt/cli`), fetches the `--curl` mod and **shows you what it changes**, then stops for your approval. For another mod: `/modjolt:try <what it does>`.

## 3. Approve it yourself

The mod is code from someone else. Nothing of it runs until **you** approve it.

For an official ModJolt mod (one listed in the catalog, at its pinned version), a **ModJolt window** opens on your screen. It says what the mod adds and what approving does. Click **Approve** if you agree, or **Show the code** to read every file first. **Not now** is the default, so pressing Return never approves. Claude cannot click this window.

For any other mod, Claude Code shows you a command like `cd ~/modjolt/<app> && <full path>/modjolt approve <mod>`. Open a **new** Terminal window (Terminal menu: Shell → New Window), paste it and press Return. It lists every file the mod changes and every command its tests run; if you are happy, type exactly what it asks and press Return. ModJolt refuses approvals it can tell come from an agent; keep Claude Code's permission prompts on.

## 4. See it work

After your approval the mod's tests run in the macOS sandbox (your home folder, other projects and the network closed). Claude Code then shows a short card (**Works**, the proof, and what happens when HTTPie updates) and the feature itself: the same command without the mod (an error) and with it (a ready curl command).

## 5. Next time

If you want this HTTPie as your everyday `http` command, ask Claude Code to make it the one you run (`modjolt use --link`). If Terminal says the command is not found, add ModJolt's folder to your PATH once:

```bash
grep -qs 'HOME/.local/bin' ~/.zshrc || echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc
```

(adds the line only if it isn't there; for bash use `~/.bash_profile` instead of `~/.zshrc`), then open a new Terminal window. To stop the app, press Control-C in the window where it runs.

## Make your own

In any app folder ModJolt made, ask Claude Code for what you want, in your own words: "Add a keyboard shortcut that toggles the dot grid", "Make the default font bigger". ModJolt keeps it as your own mod, with a check that proves it works.

To share it: "Share my mod with the community." Claude Code prepares the exact plan (a repository under your own GitHub account, its files and topics) and asks you to approve it in your own terminal with one command, which shows you every file that would be sent. It publishes only after that yes. You get a link pinned to that version. This needs the GitHub CLI, signed in (`gh auth login`).

## Change your mind

Ask Claude Code, in plain words:

- "Remove that mod" or "undo the last change": the app's code goes back; data the app stored stays.
- "Update HTTPie to the newest version and keep my mods": it checks the mods again and keeps your working version if they cannot be verified.
- "Uninstall ModJolt": removes ModJolt, its Claude Code skill and the notes it wrote into your app folders, and lists what it keeps: your app copies in `~/modjolt`, and the app's own command (for example `http`) with the exact command to remove it.

## If you get stuck

Note where it stopped and what it said, in your own words. Do not send passwords, tokens or private files. A short description of the step and the message is enough.

## Install only

In Claude Code, the plugin is all you need: `/plugin install modjolt --marketplace modjolt/modjolt`, then ask Claude.

**CLI only / other agents (advanced):** to install the `modjolt` command for your own terminal or for other agents, from the release with its `install.sh`, paste this into Claude Code:

```text
Install ModJolt from its latest official release https://github.com/modjolt/modjolt/releases/latest and, before installing, verify the release and the downloaded file with gh (gh release verify <its tag> -R modjolt/modjolt, then gh release verify-asset <its tag> <the file> -R modjolt/modjolt) and check the file against the release's own published SHA-256 file (`modjolt-<version>.tar.gz.sha256` on the release page), not a hash copied from anywhere else. Stop if any check fails. Don't change my shell profile; tell me if a PATH change is needed.
```

If anyone gives you a ModJolt link from somewhere else, check that it really is `github.com/modjolt/modjolt` before you use it. An attestation shows the file came from that release; it doesn't make the code safe.
