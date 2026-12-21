---
description: Try a ready ModJolt mod in a few minutes and see the feature before and after. With no words, the fastest starter. Example - /modjolt:try httpie curl
argument-hint: "[what the mod does, or an app name]"
---

The person wants to see ModJolt work: $ARGUMENTS

Follow the ModJolt skill for every rule; this command only sets the goal and the finish. Keep each message to the person short and plain.

1. Run `modjolt --version`. If it fails, say its words and stop.
2. Pick the mod. With no words above, use the starter: `modjolt find "httpie curl"` (HTTPie gains `--curl`, printing the request as a curl command; it runs natively on a Mac in about a minute). With words, `modjolt find "<their words>"`. Prefer a result marked as running natively on this machine, and one with no "! … is missing" line (that line names build tools this machine lacks; ask before installing any, or offer the ready download it names); if the only matches cannot be checked here, say so in one line and offer the starter instead.
3. Import the exact catalog ref `find` printed. When ModJolt asks for the person's approval, follow its NEXT line: for this official mod it is `modjolt approve <mod>`, which opens a ModJolt window on their screen. Tell them in one line that the window is coming and that only their click approves. Never click, answer or simulate it. If ModJolt instead names a command for their own Terminal, show them that one command and continue once they say it is done.
4. Finish with the result card: run `modjolt card` in the app folder and show what it prints, unchanged. Then show the feature itself, once without the mod's change and once with it: the proven check's output in `.apex/logs/<mod>--<check>--without-the-mod.log` and `.apex/logs/<mod>--<check>.log` (run `modjolt check <mod>` first if a log is missing), a few lines each; do not install the untouched app again to show it. For a command-line app also run the modded copy once: `modjolt run -- <arguments>` in the app folder (an imported mod's copy may refuse it: then show the command `modjolt use --link` makes). For a web app, the picture the checks saved. Last line: one sentence on what happens when the app updates (`modjolt update` carries the mod and re-runs its checks).
5. Ask whether to make this copy the app they really run (`modjolt use --link`). Do nothing to their everyday app without that yes.
