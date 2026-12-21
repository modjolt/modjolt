---
description: Make your own mod - describe a feature you want in an open-source app, and ModJolt keeps it working when the app updates. Example - /modjolt:make "add a --dry-run flag" to jqlang/jq
argument-hint: "\"<the feature you want>\" to <owner/repo or app name>"
---

The person wants this feature: $ARGUMENTS

Follow the ModJolt skill for every rule; this command only sets the goal, the pace and the finish. Keep each message to the person short and plain.

1. Run `modjolt --version`. If it fails, say its words and stop. If the app is not named, ask once which app.
2. Look first: `modjolt find "<the feature>" --app <owner/repo>`. If a ready mod already does it, offer that (as in /modjolt:try) before building anything.
3. Say how long it will take before starting. After `modjolt get`, if the app is large (its copy is over 500 MB, or `modjolt install` takes more than 5 minutes), tell the person it is a long first build, and offer a small app to start with instead. Good first apps: HTTPie (httpie/cli), jq (jqlang/jq), json-server (typicode/json-server), npm-check-updates (raineorshine/npm-check-updates).
4. Build it the ModJolt way: `get`, `install`, `new`, a check that fails now and will pass with the feature, the change, `save`. Show one line of progress per step, not the tool output.
5. Finish with the result card: run `modjolt card` and show what it prints, unchanged. Then show the feature working. Before and after: the proven check's output without the mod (`.apex/logs/<mod>--<check>--without-the-mod.log`) and with it (`.apex/logs/<mod>--<check>.log`), a few lines each; do not build the untouched app again to show it. For a command-line app add one real run of the modded copy with `modjolt run -- <arguments>` from the app folder (one modjolt command, so the person approves it once; input can be piped in, and its output and exit code are the app's own); for a web app, the picture the checks saved and the command that opens the copy. Last line: one sentence on updates (`modjolt update` moves the app to its next release, carries the mod and re-runs its checks).
6. Offer two next steps, nothing else: use it as their everyday app (`modjolt use --link`), or share it (`modjolt export`, then publish only with their own yes).
