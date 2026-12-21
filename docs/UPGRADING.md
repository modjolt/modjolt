# Upgrading, rolling back and uninstalling


## From 0.4.0-rc.7 to 0.4.0-rc.8

- **Update the plugin:** in a terminal, `claude plugin marketplace update modjolt && claude plugin update modjolt@modjolt`, then restart Claude Code. Your app copies and mods are not touched.
- **New:** when Claude Code starts, the plugin checks in the background whether an app you modded has a new release, and Claude says so once (`modjolt updates` lists them). `MODJOLT_NO_UPDATE_CHECK=1` turns it off.
- **New:** `modjolt run -- <arguments>` starts your modded copy once, to show a feature live.
- **New:** `modjolt diff` shows a change without git (Claude Code refuses git in an app copy).
- **Changed:** an update that conflicts names the files and leaves them for Claude to repair; `modjolt status` says first when an update is stopped part way.

## From 0.4.0-rc.6 to 0.4.0-rc.7

- **Update the plugin:** Claude Code does not update plugins from this marketplace on its own. In a terminal: `claude plugin marketplace update modjolt && claude plugin update modjolt@modjolt`, then restart Claude Code (or in Claude Code: `/plugin`, Marketplaces, update `modjolt`, then update the plugin). `modjolt --version` says when a newer release is out. Your app copies and mods are not touched.
- **New:** `/modjolt:try` and `/modjolt:make`; `modjolt card`; `modjolt status` says when an app has a new release.
- **Approvals:** official mods (in the catalog, at a pinned commit) are approved in a ModJolt window on a Mac; every other mod still in your own Terminal. `MODJOLT_NO_WINDOW=1` always uses the Terminal.
- **The new-release check** reads the app's public tags at most once a day; `MODJOLT_NO_UPDATE_CHECK=1` turns it off. From the next release it also runs in the background when Claude Code starts, and Claude says once when a modded app has a new release (`modjolt updates` lists them).
- `/modjolt:try-pyenv` is gone: `/modjolt:try pyenv pyproject` does the same.

## From 0.4.0-rc.5 to 0.4.0-rc.6

In Claude Code, update the marketplace and the plugin (`/plugin`, then Marketplaces, then update `modjolt`). Nothing in your mods changes.

On a Mac, a mod whose checks need a browser can now be added: after your approval it is in place, marked **NOT CHECKED ON THIS MAC**, and you try it yourself. Before, the import stopped. An import that stopped under rc.5 goes on with `modjolt continue`. The Linux VM (`modjolt vm setup`) is optional.

## From 0.4.0-rc.4 to 0.4.0-rc.5

In Claude Code, update the marketplace and the plugin (`/plugin`, then Marketplaces, then update `modjolt`). Nothing in your mods changes. An exported page now says "Not checked on this exact code" until the mod's checks have run on exactly the code you export: run `modjolt check <mod>`, then export again.

## Upgrade ModJolt

Download the new release from the official release page and check it against the SHA-256 published there, then run its installer:

```bash
shasum -a 256 -c modjolt-<version>.tar.gz.sha256
```

```bash
tar -xzf modjolt-<version>.tar.gz && ./modjolt-<version>/install.sh
```

The previous version stays in `~/.local/share/modjolt/<previous>`. Your apps, mods, exports and approvals are not touched: they live in your apps folder (`~/modjolt`, or `~/apex` on a machine where an earlier version put them there) and in each app's `.apex/` folder (ModJolt's project folder; the name is kept so existing apps keep working).

After an upgrade, the remembered results of every check are forgotten, because they are tied to the tool's version. The next `modjolt check` or `modjolt save` runs them again. That is slower once, and it is deliberate.

## From 0.4.0-rc.3 to 0.4.0-rc.4

Nothing to migrate in your apps, mods, approvals or exports.

- **Claude Code:** the recommended install is now the plugin, `/plugin install modjolt --marketplace modjolt/modjolt`; it brings the skill and the `modjolt` command. If you also have the CLI install, `modjolt setup` removes the skill copy it wrote earlier (only a file carrying ModJolt's mark) so Claude sees one ModJolt skill. Files you wrote yourself are left alone. A `.cursor` rule is written only if you use Cursor.
- **Linux VM on a Mac:** the VM base now includes a compiler (Debian's `build-essential`, `python3`). An existing VM gets it after `modjolt vm remove`, then `modjolt vm setup`.

## From 0.4.0-rc.2 to 0.4.0-rc.3

Nothing to migrate: apps, mods, approvals and exports are unchanged, and nothing new runs unless you ask for it. Two additions:

- **macOS, opt-in:** browser checks of someone else's mods can be verified in ModJolt's own Linux VM. Install Lima yourself (`brew install lima`), then `modjolt vm setup` once (about 0.4 GB, about 3.5 minutes). An import that stopped on refused browser checks can then go on: `modjolt continue`. Such mods read **VERIFIED (Linux VM on this Mac)**, never VERIFIED on macOS. `modjolt vm remove` deletes the VM. Without it, nothing changes. See [PLATFORMS.md](PLATFORMS.md).
- **Prefetch:** isolated installs now get the few binaries ModJolt's reviewed table names (Node.js headers, canvas prebuilt binaries), checked against pinned hashes; install scripts still run without network, and any other download fails closed with the package named. An app whose install failed on such a download in rc.2 may now install: `modjolt install`.

## From 0.4.0-rc.1 to 0.4.0-rc.2

One fix, nothing else: a check that did not complete on the app without the mod is no longer dropped in silence. Such a mod now shows **INCOMPLETE**, not VERIFIED. After upgrading, run `modjolt status` in each app folder; for any mod shown INCOMPLETE, run `modjolt save <mod>` on a quieter machine. Details and what to do if it times out again: [MODJOLT-2026-002](advisories/MODJOLT-2026-002.md).

## From 0.3.0-rc.23 to 0.4.0-rc.1

See [MIGRATION.md](https://github.com/modjolt/modjolt/blob/v0.4.0-rc.6/docs/MIGRATION.md): what changes on macOS (browser checks of someone else's mods are refused, no screen for isolated steps), approvals (unchanged except config overlays), set-up commands that survive undo, Python locks, and Linux.

## From a version that used the `apex` command (0.3.0-rc.14 and earlier)

Installing this version over an earlier one:

- **Command.** `modjolt` is the command. If the earlier installer made an `apex` command (it carries the installer's mark), it is kept and now runs the new version, so your scripts keep working. A new installation never creates `apex`, and an `apex` command from any other tool is never touched.
- **Claude Code skill.** The skill is now called `modjolt`. The earlier `apex-mods` skill is removed when it carries ModJolt's mark, and replaced by the new one. A skill of either name written by someone else is left alone, and reported.
- **Apps folder.** New installations keep apps in `~/modjolt`. If `~/apex` holds ModJolt's own records (its approvals file, or app copies in ModJolt's format) and there is no `~/modjolt` yet, ModJolt keeps using `~/apex`, so existing apps, approvals and launchers keep working. A folder called `~/apex` without those records is never taken over. Nothing is moved. To choose a folder yourself, set `MODJOLT_HOME` (the old `APEX_HOME` is still read).
- **Notes in app folders.** The short agent notes are renamed (`.cursor/rules/modjolt.mdc`, `.claude/skills/modjolt/`); the old-named ones are replaced the next time ModJolt rewrites them, and only when they carry its mark.
- **Mods and checks.** Nothing about a mod changes: its content hash, pinned links and approvals stay valid. Checks and builds receive both `MODJOLT_BUILD`, `MODJOLT_ROOT`, `MODJOLT_CHECKS`, `MODJOLT_MOD_DIR` and the older `APEX_…` names, so mods made earlier keep working.

## Roll back ModJolt

```bash
ln -sfn ~/.local/share/modjolt/<previous> ~/.local/share/modjolt/current
```

Both versions read the same `.apex/` folders. A project written by a newer version can be read by an older one as long as the mod format is the same (`apexMod: 2`). An older version refuses a mod in a newer format instead of guessing. Rolling back to a version before the rename brings back its `apex` command only if that command still exists.

## From 0.2.x to 0.3.0

- **Approvals are asked again.** 0.3.0 binds an approval to more of a mod (its parents, the commands it suggests, the app) and requires it before anything of the mod runs. Approvals recorded by 0.2.x no longer count. In a project with mods you imported from someone else, `modjolt check`, `modjolt save` and the app's tests stop with "not approved". Run the command ModJolt prints, `modjolt import '<its source>' --replace`, which fetches it again and shows it; approve it with `modjolt approve` in your own terminal; then run the import once more. Mods you made yourself and the bundled examples are not affected.
- **Package caches move.** Checks, builds and installs keep their caches in a per-project folder (`~/Library/Caches/modjolt-untrusted/` on macOS, `~/.cache/modjolt-untrusted/` on Linux) instead of your own `~/.npm`, `~/.cargo`, `~/go`. The first install of each project downloads its dependencies again, and each project keeps its own copy (for example about 0.7 GB for a Go server). You can delete that folder at any time; it is rebuilt.
- A Rust project's checks use their own `CARGO_HOME`, so settings in your `~/.cargo/config.toml` (mirrors, private registries) do not apply to them.
- Launchers made by 0.2.x keep working; the next `modjolt use --link` rewrites them.

## Projects made before 0.2.0

- Mods from 0.1 (no `apexMod` field) are read as they are. Exporting one again writes format 2, with a content hash, pinned parents and an author.
- The command you use (`modjolt use --link`) runs a finished snapshot in `.apex/active/`, not the working copy. A launcher made by 0.1 is reported as unsafe in `modjolt status`. Run `modjolt use --link` once inside the app to replace it.
- Mods that you imported under 0.1 are fetched again and approved fresh before anything of them runs.

## Roll back an app

Inside the app's folder:

| You want | Command |
|---|---|
| Undo the last step (save, update, import, remove) | `modjolt undo` |
| Go back further | `modjolt history`, then `modjolt rollback <n>` |
| Take one mod out | `modjolt remove <mod>` |
| Stop an update or import that stopped for a fix | `modjolt abort` |
| Your usual command back to the stock app | `modjolt use --off` |

Each one switches the command you use only when it has finished, in one step. While it runs, the command keeps running the previous finished state.

**Data is not rolled back.** If a mod or an update changed what an app stores (a database schema, a config format), going back restores the code, not the data. `modjolt update` warns before it carries a change to migration or schema files. Back up the app's data first.

## Uninstall

```bash
./modjolt-<version>/install.sh --uninstall
```

(or ask your agent: "Uninstall ModJolt".)

**Removed**, and only where ModJolt made them (each carries its mark):

- the `modjolt` command, and an `apex` command made by an earlier ModJolt installer;
- ModJolt's program files in `~/.local/share/modjolt` (including the previous version kept for rollback);
- the Claude Code skill (`modjolt`, or `apex-mods` from an earlier version) and ModJolt's section in Codex's and Gemini CLI's guide files;
- the short agent notes ModJolt wrote into each app folder (`AGENTS.md`, `.cursor/rules/modjolt.mdc`, `.claude/skills/modjolt/`, and their earlier names); an app's own file of the same name is never touched.

**Kept**, and listed when you uninstall:

- your apps folder with every app copy, its mods, exports and approvals;
- each app's own command made by `modjolt use --link` (for example `~/.local/bin/excalidraw`): it keeps running your customised app. The uninstaller prints each one with its path; to remove one, delete that file (`rm <path>`). Before uninstalling you can also run `modjolt use --off` inside the app's folder;
- the per-project caches in `~/Library/Caches/modjolt-untrusted/` (safe to delete);
- `~/Library/Application Support/ModJolt/`: which projects ran someone else's code (so they are never trusted again by themselves) and the sealed copies your app commands run. Delete it only after removing those commands, and only if you also delete the app copies;
- everything else: other tools, skills and settings, including any `apex` command or `~/apex` folder that is not ModJolt's.

To remove your app copies too, delete the apps folder yourself after uninstalling.
