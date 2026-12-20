<!-- ModJolt public landing page, built around one Claude Code journey: brand and what ModJolt does; install once (the plugin); then just ask (use an existing mod, with the VERIFIED_INSTALL pyenv request verified on macOS 2026-12-13, or make your own); the FEATURED_MODS gallery; use, combine, share, maintain; the CATALOG; what works today; trust; docs. FEATURED_MODS and CATALOG are generated from the catalog (render-catalog.py). Install text names no version or hash: the plugin is pinned to the release by its marketplace (scripts/check-release-docs.mjs enforces this); the CLI-only install lives in docs/QUICKSTART.md#install-only. Do not put a browser-check mod in VERIFIED_INSTALL until a Mac can finish it. docs/brand images are made by positioning.py from real verification screenshots. -->
<p align="center">
  <img src="docs/brand/landing/launch-hero.png" alt="ModJolt: Make the feature. Keep the change. Real examples: Excalidraw adjustable arrowheads, npm-check-updates changelog links, and Uptime Kuma ping charts." width="100%">
</p>

**Game modding, but for the open-source apps you use every day.**

Claude Code writes the change. ModJolt turns it into a reusable mod with behavior checks and version pins, so you can install, combine, share and maintain your customizations.

[Download](#download) · [Use a mod](#try-it) · [Create your own](#make-your-own) · [Share a mod](#share-your-mod) · [Explore the catalog](#the-catalog) · [The 50 most-wanted features](docs/most-wanted/README.md) · [Ask for a feature](https://github.com/modjolt/modjolt/issues/new?template=mod-idea.yml) · [Help out](#help-out)

Open source · Local-first · No ModJolt account · [Platforms](docs/PLATFORMS.md) · [Security](SECURITY.md)

**Early access.** [What works today](#early-access) · [Tell us what to build next](https://github.com/modjolt/modjolt/issues/new?template=mod-idea.yml)

<a name="gravity"></a>

[![An Excalidraw architecture diagram with gravity on: erasing one arrow drops payments, which drags down the services tied to it; then a tower of boxes topples when its small red block is erased, and undo puts it back](docs/gravity/gravity.gif)](https://modjolt.github.io/excalidraw-gravity/)

**Excalidraw, with gravity.** Erase one arrow in an architecture diagram and watch the rest come down. Nobody asked for this one. It is a ModJolt mod, like the ones below.

### [▶ Play with it in your browser](https://modjolt.github.io/excalidraw-gravity/)

Open your own diagram in it and record the fall. [Tell us how it runs in your browser](https://github.com/modjolt/modjolt/issues/14). [Get the mod](https://github.com/modjolt/excalidraw-gravity) · [Download it as one file](https://github.com/modjolt/modjolt/releases/download/gravity-demo-2/excalidraw-gravity.html) (8 MB, works offline) · [How it is built](docs/gravity/demo-source/README.md)

<a name="download"></a>

## Download and use

Apps you know, with the features people asked for. Nothing to install first, and no account.

| App | What it can do now | Get it |
|---|---|---|
| **TypeScript** | `@ts-ignore` for a whole block, and for one error code. Versions 7 and 6 | [npm command](https://github.com/modjolt/typescript-ignore-blocks#readme) |
| **Excalidraw** | Paste a spreadsheet as a table, dot paper, arrowhead and corner sizes | [Open in your browser](https://github.com/modjolt/modjolt/releases/download/most-wanted-demo-1/excalidraw-5-mods.html) (8 MB) |
| **Prettier** | Keep line breaks in chains and destructuring, `<br>` without a slash, ignore a range | [Try it on your code](https://github.com/modjolt/prettier-keep-my-code/releases/latest/download/prettier-keep-my-code.html) (4 MB) · [add to a project](https://github.com/modjolt/prettier-keep-my-code#readme) |
| **Swagger UI** | An example for every `oneOf` and `anyOf` variant, and four more | [Open in your browser](https://github.com/modjolt/swagger-ui-variant-examples/releases/latest/download/swagger-ui-edition.html) (4 MB) |
| **CyberChef** | Brotli, Zstandard and SVG images | [Download the zip](https://github.com/modjolt/cyberchef-zstd/releases/latest) (51 MB) |
| **TensorFlow Playground** | Train the network on your own CSV or JSON file | [Open in your browser](https://github.com/modjolt/playground-custom-data/releases/latest/download/playground-custom-data.html) (0.5 MB) |
| **cryptii** | Base58 and Base58Check, both ways | [Open in your browser](https://github.com/modjolt/cryptii-base58/releases/latest/download/cryptii-base58.html) (0.3 MB) |
| **json-server** | `--delay` is back | [Install command](https://github.com/modjolt/json-server-delay#readme) |
| **HTTPie** | `--curl` prints any request as a curl command, with logins and files | [Run or install command](https://github.com/modjolt/httpie-to-curl#readme) |
| **Netron** | See a weight tensor as a heatmap, on your own model | [One command with uv](https://github.com/modjolt/netron-tensor-heatmap#readme) |
| **FullCalendar** | A month view that scrolls on without an end, for React, Vue, Angular and plain JavaScript | [Try it in one file](https://github.com/modjolt/fullcalendar-infinite-scroll/releases/latest/download/calendar.html) (1 MB) |
| **Helm** | `helm package` with `--set` and `--values`, and the comments stay | [Install command](https://github.com/modjolt/helm-package-values#readme) |
| **npm-check-updates** | A link to the changelog of every upgrade | [Run command](https://github.com/modjolt/npm-check-updates-changelog-links#readme) |

The files that open in your browser work offline (the Playground gets its icons from Google Fonts): save the file, then open it. These are unofficial copies, not made or endorsed by the apps' projects. [All the mods](#the-catalog)

<a name="help-out"></a>

**Want to help?** [Pick what suits you](CONTRIBUTING.md): a [good first issue](https://github.com/modjolt/modjolt/labels/good%20first%20issue), [Windows support](https://github.com/modjolt/modjolt/issues/18), [a new language](https://github.com/modjolt/modjolt/labels/new-language), [a translation](https://github.com/modjolt/modjolt/issues/24), [Omarchy](https://github.com/modjolt/modjolt/labels/omarchy), or a [task without code](https://github.com/modjolt/modjolt/labels/no-code). You can also build a [wanted mod](https://github.com/modjolt/modjolt/labels/community-mod) in your own repository, and the catalog links to it.

**Contributors:** [@segfaulrr](https://github.com/segfaulrr) ([#8](https://github.com/modjolt/modjolt/pull/8), [#9](https://github.com/modjolt/modjolt/pull/9), [#10](https://github.com/modjolt/modjolt/pull/10)), [@MuhammadWahaj075](https://github.com/MuhammadWahaj075) ([#25](https://github.com/modjolt/modjolt/pull/25), [#29](https://github.com/modjolt/modjolt/pull/29), [#30](https://github.com/modjolt/modjolt/pull/30)), [@haseemajaz](https://github.com/haseemajaz) ([#31](https://github.com/modjolt/modjolt/pull/31)), [@limeefun](https://github.com/limeefun) ([#32](https://github.com/modjolt/modjolt/pull/32)), [@Terru03](https://github.com/Terru03) ([#33](https://github.com/modjolt/modjolt/pull/33)), [@Divyanshgupta2580](https://github.com/Divyanshgupta2580) ([#38](https://github.com/modjolt/modjolt/pull/38)), [@tejavision](https://github.com/tejavision) ([#51](https://github.com/modjolt/modjolt/pull/51)). Thank you. Every merged pull request gets its author a place on this line.

<a name="vscode"></a>

[![The VS Code window while settings.json changes: the explorer, tabs and title switch to Georgia, Futura and Comic Sans MS, then grow to 20 pixels and shrink to 10, while the code keeps its own font and size](docs/most-wanted/images/vscode-font-size.gif)](https://github.com/modjolt/vscode-ui-font)

**The most-voted open request in VS Code, as a mod.** [Change the font and size of the interface](https://github.com/microsoft/vscode/issues/519): 3,817 votes, open since 2015. Code and the terminal keep their own. [Get the mod, or the plain patch](https://github.com/modjolt/vscode-ui-font).

**The most-voted one in uv:** [name your commands in `pyproject.toml` and run them with `uv run`](https://github.com/modjolt/uv-tasks), like npm scripts (724 votes). [See what else people are waiting for](docs/most-wanted/README.md).

<a name="before-you-start"></a><a name="claude-code-plugin"></a>

## Install once in Claude Code

```text
/plugin install modjolt --marketplace modjolt/modjolt
```

<sub>On a narrow screen the line may be cut off: use the copy button, or type <code>/plugin install modjolt</code> then <code>--marketplace modjolt/modjolt</code> on the same line.</sub>

One plugin brings ModJolt's skill and its `modjolt` command, pinned to the current release. You need Node.js 20, 22 or 24 (Node 25 and newer are not supported; this release was tested on Node.js 22) and git; if Node.js is missing or too old, Claude tells you what to install. There is no ModJolt account. On Linux you also need bubblewrap ([PLATFORMS](docs/PLATFORMS.md)).

## Then just ask

<a name="try-a-mod"></a><a name="try-a-mod-today"></a><a name="try-it"></a>

### Use an existing mod

Describe what you want, for example "find a ModJolt mod for &lt;app&gt; that &lt;does what you want&gt;". Claude finds published mods and imports the pinned one, then shows you what it changes, and **you approve it yourself, in your own Terminal window**. Every mod's page also has its own copy-paste request, pinned to that exact mod.

The one to start with on a Mac adds an opt-in to [pyenv](https://github.com/pyenv/pyenv). No browser and no build. Paste:

<!-- VERIFIED_INSTALL:BEGIN -->
```text
Give me pyenv/pyenv with this exact mod: https://github.com/modjolt/pyenv-pyproject/tree/686e582a12feda02aa734bc4a311f36f35c1ca6c/pyproject and nothing else. Use ModJolt from the Claude Code plugin. Use a fresh copy of the pyenv version the mod names. Show me what the mod changes and stop for my own approval before any third-party code runs. Then show me it working.
```

Claude downloads pyenv v2.9.0 into a new folder, fetches this mod, and shows you what it changes. **You approve it yourself, in your own Terminal window.** Nothing in the mod runs before that. Then the checks run. With `PYENV_PYPROJECT=1`, `pyenv version` names the Python it picked from `pyproject.toml`. Without that variable, pyenv behaves as it does today. `.python-version` still wins.
<!-- VERIFIED_INSTALL:END -->

<a name="what-would-you-change"></a><a name="make-your-own"></a><a name="create-your-own"></a>

### Make your own

You don't need an existing mod or anyone's permission. Describe the change in your own words:

```text
Use ModJolt to add <my feature> to a fresh local copy of <my open-source app>.
Keep it as a reusable mod with behavior checks, let me approve anything third-party before it runs,
then verify the feature and show me the working app.
```

Claude makes the change and the checks for it, and ModJolt verifies it: a check counts only when it **fails without the change and passes with it**. Time depends mostly on the app being installed and built; a large web app like Excalidraw took about an hour the first time ([evidence](docs/EVIDENCE.md)). If the app already has a setting or plugin that does what you want, use that instead.

<a name="share-your-mod"></a>

### Share a mod

Made a customization you want others to use? Ask Claude:

```text
Use ModJolt to prepare this mod for sharing. Show me the publication plan and stop for my own approval.
```

Keep it as a local export, or publish it under your own GitHub account after reviewing the exact content. Other people can discover public mods and import a pinned version. Community mods are independent, not endorsed by ModJolt. Publishing is new: if anything gets in your way, [tell us](https://github.com/modjolt/modjolt/discussions/categories/q-a) and we will help.

**Your feature. Your repository. Your choice to share.**

<a name="explore-the-mods"></a><a name="real-requests-working-solutions"></a>

## Real requests. Working solutions.

People asked these apps for these features, often for years. Each mod below adds one to **your own local copy** of the app, and each picture is a real screenshot from the mod's verification run. These are official mods, built by the ModJolt project; community mods are [listed separately](#the-catalog).

Where a caption says the app **runs on macOS, its checks do not**, the mod works on a Mac but its automatic checks need a browser there, so ModJolt marks it NOT CHECKED ON THIS MAC and you decide. Every mod is in the catalog below.

<!-- FEATURED_MODS:BEGIN -->
**On a Mac.**

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/json-server-delay"><img src="docs/catalog/cards/delay.jpg" alt="Screenshot: json-server with the delay mod. Test your front end against a slow API." width="100%"></a><br>
      <strong>json-server</strong><br>
      v1 dropped --delay, so a slow API meant throttling the whole browser. Now one flag delays just the mock API.<br>
      <a href="https://github.com/modjolt/json-server-delay"><strong>Get the mod →</strong></a><br>
      <sub>v1.0.0-beta.15 · Runs on macOS · Runs on Linux (Debian VM) · asked for in <a href="https://github.com/typicode/json-server/issues/1545">json-server#1545</a></sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/npm-check-updates-changelog-links"><img src="docs/catalog/cards/changelog-links.jpg" alt="Screenshot: npm-check-updates with the changelog-links mod. Changelog links for upgrades." width="100%"></a><br>
      <strong>npm-check-updates</strong><br>
      No way to see what changed. Now each upgrade links to its changelog or release notes.<br>
      <a href="https://github.com/modjolt/npm-check-updates-changelog-links"><strong>Get the mod →</strong></a><br>
      <sub>v23.1.1 · Runs on macOS · Runs on Linux (Debian VM) · asked for in <a href="https://github.com/raineorshine/npm-check-updates/issues/570">npm-check-updates#570</a></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/excalidraw-arrowhead-size"><img src="docs/catalog/cards/arrowhead-size.jpg" alt="Screenshot: Excalidraw with the arrowhead-size mod. Make arrowheads smaller or larger, per arrow." width="100%"></a><br>
      <strong>Excalidraw</strong><br>
      Small / Medium / Large arrowheads per arrow, from the properties panel; Medium is stock; saved in the drawing.<br>
      <a href="https://github.com/modjolt/excalidraw-arrowhead-size"><strong>Get the mod →</strong></a><br>
      <sub>v0.18.1 · Runs on macOS, its checks do not · Runs on Linux (Debian VM) · asked for in <a href="https://github.com/excalidraw/excalidraw/issues/6712">excalidraw#6712</a></sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/cryptii-base58"><img src="docs/catalog/cards/base58.jpg" alt="Screenshot: cryptii with the base58 mod. Base58 and Base58Check." width="100%"></a><br>
      <strong>cryptii</strong><br>
      No Base58 brick. Now encode and decode Base58 (Bitcoin, Flickr, Ripple) with optional Base58Check.<br>
      <a href="https://github.com/modjolt/cryptii-base58"><strong>Get the mod →</strong></a><br>
      <sub>v4.0.11 · Runs on macOS, its checks do not · Runs on Linux (Debian VM) · asked for in <a href="https://github.com/cryptii/cryptii/issues/96">cryptii#96</a></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/homer-collapsible-groups"><img src="docs/catalog/cards/collapsible-groups.jpg" alt="Screenshot: Homer with the collapsible-groups mod. Collapse the dashboard groups you don't need." width="100%"></a><br>
      <strong>Homer</strong><br>
      Too many groups on one dashboard. Now a click on a title folds it away.<br>
      <a href="https://github.com/modjolt/homer-collapsible-groups"><strong>Get the mod →</strong></a><br>
      <sub>v26.12.1 · Runs on macOS, its checks do not · Runs on Linux (Debian VM) · asked for in <a href="https://github.com/homer-dashboard/homer/issues/161">homer#161</a></sub>
    </td>
    <td width="50%" valign="top">
      <a href="https://github.com/modjolt/excalidraw-corner-radius"><img src="docs/catalog/cards/corner-roundness.jpg" alt="Screenshot: Excalidraw with the corner-roundness mod. Choose how round each rectangle's corners are." width="100%"></a><br>
      <strong>Excalidraw</strong><br>
      Small, medium or large corner radius for round rectangles, per rectangle.<br>
      <a href="https://github.com/modjolt/excalidraw-corner-radius"><strong>Get the mod →</strong></a><br>
      <sub>v0.18.1 · Runs on macOS, its checks do not · Runs on Linux (Debian VM) · asked for in <a href="https://github.com/excalidraw/excalidraw/issues/3600">excalidraw#3600</a></sub>
    </td>
  </tr>
</table>

*Real screenshots of each mod running in its app, taken during the mod's verification run.*

**[See all 70 mods for 38 apps ↓](#the-catalog)**
<!-- FEATURED_MODS:END -->

<a name="keep-it"></a><a name="ai-made-software-easy-to-change-keeping-those-changes-is-the-hard-part"></a>

## Use, combine, share, maintain

- **Apply several mods** to one app, or build your own on top of someone else's, kept as a pinned dependency ([mod format](spec/mod-format.md)).
- **Export or publish** a mod: ask *"Share my mod with the community."* Claude prepares a repository under your own GitHub account, and nothing is sent until you approve it in your own terminal; for just a folder, ask for an export ([SECURITY](SECURITY.md)).
- **Carry it onto a new release** with `modjolt update`, or ask *"Update my app to the new release and keep my mods."* Every mod's checks run again; if they fail, your agent helps repair the mod, and your working version stays until the update is verified. Nothing updates in the background ([UPGRADING](docs/UPGRADING.md)).
- **Recover** with `modjolt discard`, `modjolt undo` or `modjolt abort`. That restores code, not the app's stored data: back up first ([UPGRADING](docs/UPGRADING.md#roll-back-an-app)).

<p align="center"><img src="docs/brand/landing/keep-it.png" alt="Your app today: version 1 with your mods, pinned and working. 1, a new release upstream: you choose when to move. 2, verify on version 2: each mod's checks run. 3, repair if needed: your agent helps, guided by the checks. Then either verified, version 2 with your mods, or not verified, and your working version 1 stays. Nothing updates in the background. Checks catch what they test; undo restores code, not app data." width="100%"></p>

<p align="center"><img src="docs/brand/landing/share-the-feature.png" alt="Diagram. My customized app: the app version 1 with two mods on top, your feature and a friend's mod. Then: 1 upstream update, version 2 is out; 2 verify behavior, each mod's checks run again; 3 repair if needed, your agent helps fix what fails; 4 keep a working version, if not verified the old one stays. Result: the app version 2 with both mods, checks passed. To share it: a fork is the whole customized app, hard to update and combine; a mod is one feature and one pinned GitHub link that others can install, combine or build on." width="100%"></p>

<p align="center"><img src="docs/brand/landing/make-keep-share.gif" alt="A 36-second story: a cover showing Excalidraw with isometric dots, then Excalidraw as it ships with grid lines; the request for a dot grid; the dot grid working; the mod's folder on GitHub with its intent, code change, checks and pins; a second mod by another author adding isometric dots on top; the pinned link someone else pastes; Excalidraw updating from 0.18.0 to 0.18.1 with both mods' checks passing again without repair; and the line Make the feature. Keep the change." width="100%"></p>

<p align="center"><sub>Real screenshots and checks from the mods' verification runs, assembled into a slideshow. The Excalidraw 0.18.0 → 0.18.1 update was a patch release; bigger updates are more likely to need repair. The two mod authors are simulated personas. <a href="docs/images/DEMO-NOTES.md">How the demo was made</a>.</sub></p>

## The catalog

<!-- CATALOG:BEGIN -->
**69 of 70 mods are ready to use today**: someone else can install them with ModJolt 0.4.0-rc.6, on a Mac, or on Linux as checked in our Debian VM. One is published with its checks and evidence, but is **waiting** for a checked way to install it; it doesn't count as ready until it has one.

| App | Mod | What you get | Verified on | On a Mac | On Linux | Ready |
|---|---|---|---|---|---|---|
| **[VS Code](https://github.com/microsoft/vscode)** | [ui-font](https://github.com/modjolt/vscode-ui-font) | Two settings, workbench.fontFamily and workbench.fontSize, change the font and the size of the whole VS Code interface at once. Code and the terminal keep their own. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-ui-font/releases/latest) |
|  | [mouse-shortcuts](https://github.com/modjolt/vscode-mouse-shortcuts) | Mouse buttons and the wheel in keybindings.json: middle click, side buttons, ctrl+click or any combination can run any VS Code command, and built-in clicks can be turned off. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac |
|  | [view-widths](https://github.com/modjolt/vscode-view-widths) | Give each side bar view its own width in VS Code: workbench.sideBar.viewWidths sets a width per view and a default, workbench.secondarySideBar.viewWidths does the same for the secondary side bar, and workbench.sideBar.rememberWidthPerView keeps the width each view was dragged to. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-view-widths/releases/latest) |
|  | [ext-workspace](https://github.com/modjolt/vscode-workspace-extensions) | Turn extensions off or on per project in VS Code from the workspace settings: extensions.disabledInWorkspace and extensions.enabledInWorkspace, in .vscode/settings.json or a .code-workspace file, honoured only in trusted workspaces. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-workspace-extensions/releases/latest) |
|  | [activity-icon-size](https://github.com/modjolt/vscode-activity-bar-icon-size) | A setting for the size of VS Code's Activity Bar icons, workbench.activityBar.iconSize (12 to 48 px): make them bigger or smaller, with the bar growing to fit, live. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-activity-bar-icon-size/releases/latest) |
|  | [vertical-tabs](https://github.com/modjolt/vscode-vertical-tabs) | Vertical tabs in VS Code: workbench.editor.verticalTabs shows each editor group's tabs in a column on its left, with file icons, the active, preview and unsaved state, close by button or middle click, and a width setting. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-vertical-tabs/releases/latest) |
|  | [macro-recording](https://github.com/modjolt/vscode-macro-recording) | Keyboard macros in VS Code, as in Emacs: Ctrl/Cmd+Shift+Alt+R records what you type and the shortcuts you press in the editor, the same keys stop it, Ctrl/Cmd+Shift+Alt+P plays it, and Macro: Play Repeatedly plays it N times. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-macro-recording/releases/latest) |
|  | [settings-extends](https://github.com/modjolt/vscode-settings-extends) | "extends" in VS Code's settings.json: user or folder settings extend one or more shared settings files, which apply first; the file's own settings override them, [language] blocks merge, changes apply live. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-settings-extends/releases/latest) |
|  | [sidebar-autohide](https://github.com/modjolt/vscode-sidebar-autohide) | A primary side bar that hides itself: it opens over the editor (the code does not move) when the pointer rests on the activity bar or a view opens, and hides when you go back to the editor. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-sidebar-autohide/releases/latest) |
|  | [statusbar-order](https://github.com/modjolt/vscode-statusbar-order) | Drag status bar items with the mouse to another place, on either side; the order is kept in workbench.statusBar.itemOrder and can be written by hand. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-statusbar-order/releases/latest) |
|  | [toolbar](https://github.com/modjolt/vscode-toolbar) | A toolbar below the title bar with buttons for any commands, with their own icons, ones you pick, or text; set in workbench.toolbar.items. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-toolbar/releases/latest) |
|  | [tab-stacks](https://github.com/modjolt/vscode-tab-stacks) | Grouped tabs in the tab bar: a name and a colour, collapse to the name and expand, kept per workspace. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-tab-stacks/releases/latest) |
|  | [parameter-hints-below](https://github.com/modjolt/vscode-parameter-hints-below) | Parameter hints below the cursor, so the code above stays in view: editor.parameterHints.position. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-parameter-hints-below/releases/latest) |
|  | [find-widget-font](https://github.com/modjolt/vscode-find-widget-font) | A font size and font for the Find and Replace boxes, which grow to fit: editor.find.fontSize, editor.find.fontFamily. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-find-widget-font/releases/latest) |
|  | [auto-closing-pairs](https://github.com/modjolt/vscode-auto-closing-pairs) | Choose, per language, which pairs close as you type and wrap a selection, such as backticks and asterisks in Markdown: editor.language.autoClosingPairs. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-auto-closing-pairs/releases/latest) |
|  | [workspace-folder-colors](https://github.com/modjolt/vscode-workspace-folder-colors) | A colour for each folder of a multi-root workspace, tinting its rows in the Explorer and its tabs: workbench.workspaceFolderColors. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-workspace-folder-colors/releases/latest) |
|  | [task-env-file](https://github.com/modjolt/vscode-task-env-file) | An envFile option for tasks in tasks.json, like launch.json has: the task gets the variables of a .env file. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-task-env-file/releases/latest) |
|  | [whitespace-selection-trailing](https://github.com/modjolt/vscode-whitespace-selection-trailing) | Whitespace shown in the selection and at the ends of lines, both at once: editor.renderWhitespace "selectionAndTrailing". | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-whitespace-selection-trailing/releases/latest) |
|  | [suggest-min-word-length](https://github.com/modjolt/vscode-suggest-min-word-length) | Suggestions only after a few typed characters: editor.suggest.minWordLength. Ctrl+Space still shows them at once. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-suggest-min-word-length/releases/latest) |
|  | [command-center-width](https://github.com/modjolt/vscode-command-center-width) | A width setting for the Command Center in the title bar, so a long window title fits: window.commandCenterWidth. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-command-center-width/releases/latest) |
| **[Excalidraw](https://github.com/excalidraw/excalidraw)** | [dot-grid](https://github.com/modjolt/excalidraw-dot-grid) | Dot-grid paper instead of grid lines, switchable from Excalidraw's own menu. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
|  | [iso-dot-grid](https://github.com/modjolt/excalidraw-isometric-grid) | Isometric dot paper for sketching 3D boxes and isometric diagrams. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
|  | [arrowhead-size](https://github.com/modjolt/excalidraw-arrowhead-size) | Small / Medium / Large arrowheads per arrow, from the properties panel; Medium is stock; saved in the drawing. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
|  | [paste-table](https://github.com/modjolt/excalidraw-paste-table) | Paste cells copied from a spreadsheet (Google Sheets, Excel) as a grouped hand-drawn table; chart pasting, text and elements unchanged. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
|  | [corner-roundness](https://github.com/modjolt/excalidraw-corner-radius) | Small, medium or large corner radius for round rectangles, per rectangle. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
|  | [gravity](https://github.com/modjolt/excalidraw-gravity) | Drawings obey gravity: shapes fall and stack, arrows hang like ropes, locked shapes hold still, and undo puts it all back. | v0.18.1 | runs; its checks do not | not checked yet | **ready**: Mac |
|  | [pen-side-button-eraser](https://github.com/modjolt/excalidraw-pen-side-button) | Hold a pen's side button to erase in Excalidraw, let go to get your tool back. | v0.18.1 | not checked yet | not checked yet | waiting |
| **[Swagger UI](https://github.com/swagger-api/swagger-ui)** | [oauth-scopes](https://github.com/modjolt/swagger-ui-oauth-scopes) | The OAuth scopes each operation requires, shown next to its padlock in Swagger UI. | v5.36.0 | runs; its checks do not | known issue | **ready**: Mac |
|  | [variant-examples](https://github.com/modjolt/swagger-ui-variant-examples) | An example for every oneOf and anyOf variant in Swagger UI, in responses and request bodies, with a menu to choose. | v5.36.0 | runs natively | not checked yet | **ready**: Mac |
|  | [model-links](https://github.com/modjolt/swagger-ui-model-links) | Deep links to schemas in Swagger UI: a URL per schema and a jump icon next to every $ref type. | v5.36.0 | runs; its checks do not | known issue | **ready**: Mac |
|  | [example-placeholders](https://github.com/modjolt/swagger-ui-example-placeholders) | Parameter examples show as placeholders in Try it out instead of being sent as values; defaults still fill in. | v5.36.0 | runs; its checks do not | known issue | **ready**: Mac |
|  | [lock-icon](https://github.com/modjolt/swagger-ui-lock-icon) | Swagger UI padlocks closed until you authorize, open after, like a real lock. | v5.36.0 | runs; its checks do not | known issue | **ready**: Mac |
| **[CyberChef](https://github.com/gchq/CyberChef)** | [brotli](https://github.com/modjolt/cyberchef-brotli) | Brotli Compress and Brotli Decompress operations in CyberChef, lazily loaded. | v11.7.0 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
|  | [zstd](https://github.com/modjolt/cyberchef-zstd) | Zstd Compress and Decompress operations in CyberChef, with Detect File Type and Magic support. | v11.7.0 | runs; its checks do not | not checked yet | **ready**: Mac |
|  | [svg](https://github.com/modjolt/cyberchef-svg-render) | Render Image shows SVG safely (as an image, no scripts run), with an optional background. | v11.7.0 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[Element](https://github.com/element-hq/element-web)** | [account-notification-sound](https://github.com/modjolt/element-account-notification-sound) | One notification sound for the whole Element account: choose it once in Settings > Notifications. | v1.12.38 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/element-account-notification-sound/releases/latest) |
|  | [sidebar-favourites-people](https://github.com/modjolt/element-sidebar-favourites-people) | Favourites and People back in Element's space bar, each with an unread badge: Settings > Sidebar. | v1.12.38 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/element-sidebar-favourites-people/releases/latest) |
| **[AdGuard Home](https://github.com/AdguardTeam/AdGuardHome)** | [rewrite-ttl](https://github.com/modjolt/adguardhome-rewrite-ttl) | DNS rewrites get their own TTL, for example 300 seconds, so devices stop asking again every 10 seconds, while blocked answers keep their short TTL. | v1.0.2 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/adguardhome-rewrite-ttl/releases/latest) |
| **[Atuin](https://github.com/atuinsh/atuin)** | [up-inline](https://github.com/modjolt/atuin-up-inline) | Atuin's up arrow, the classic way: with up_arrow_inline = true, Up and Down step through Atuin history on the command line itself (prefix = what you typed), instead of opening the full-screen search. zsh and bash. | v18.29.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/atuin-up-inline/releases/latest) |
| **[AWS CLI](https://github.com/aws/aws-cli)** | [config-d](https://github.com/modjolt/aws-cli-config-d) | Keep AWS profiles in separate files in ~/.aws/config.d/, one per organization or team, and the AWS CLI reads them all as part of ~/.aws/config. | 2.44.3 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/aws-cli-config-d/releases/latest) |
| **[Backrest](https://github.com/garethgeorge/backrest)** | [restore-original](https://github.com/modjolt/backrest-restore-original) | Restore files from a Backrest snapshot straight back to where they were backed up, with an overwrite mode you choose: keep, replace if older, replace if changed, or always replace. | v1.15.1 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/backrest-restore-original/releases/latest) |
| **[ChartDB](https://github.com/chartdb/chartdb)** | [comments-on-diagram](https://github.com/modjolt/chartdb-table-comments) | Table and column comments written on the ChartDB diagram (and in image exports). | v1.21.0 | runs; its checks do not | not checked yet | **ready**: Mac |
| **[commitizen](https://github.com/commitizen/cz-cli)** | [hook-first](https://github.com/modjolt/cz-cli-hook-first) | Run the git pre-commit hook before the commitizen prompt, so a failing hook doesn't discard your message. | v6.1.0 | runs natively | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[cryptii](https://github.com/cryptii/cryptii)** | [base58](https://github.com/modjolt/cryptii-base58) | Base58 and Base58Check encoding in cryptii, with Bitcoin, Flickr, Ripple or custom alphabets. | v4.0.11 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[desktop](https://github.com/desktop/desktop)** | [history-graph](https://github.com/modjolt/desktop-history-graph) | A commit graph beside the commits in GitHub Desktop's History: a lane for the main line, a lane and colour for each branch, a line from every commit to its parents. A setting in Appearance turns it off. | release-4.0.1 | runs natively | known issue | **ready**: Mac, and a [download](https://github.com/modjolt/desktop-history-graph/releases/latest) |
| **[Docusaurus](https://github.com/facebook/docusaurus)** | [code-wrap-default](https://github.com/modjolt/docusaurus-code-wrap-default) | A site-wide option to wrap Docusaurus code blocks by default, keeping the per-block toggle. | v3.10.2 | runs; its checks do not | not checked yet | **ready**: Mac |
| **[fd](https://github.com/sharkdp/fd)** | [config-file](https://github.com/modjolt/fd-config-file) | fd reads default options from a config file named by FD_CONFIG_PATH (opt-in); the command line wins and --no-config skips it. | v10.5.2 | runs natively | not checked yet | **ready**: Mac |
| **[Flame](https://github.com/pawelmalak/flame)** | [simple-icons](https://github.com/modjolt/flame-simple-icons) | Brand icons from Simple Icons (si:github) for Flame apps and bookmarks, drawn like its Material Design icons. | v2.4.0 | runs; its checks do not | not checked yet | **ready**: Mac |
| **[FullCalendar](https://github.com/fullcalendar/fullcalendar)** | [infinite-month](https://github.com/modjolt/fullcalendar-infinite-scroll) | A month calendar that scrolls on without an end, in both directions, with the title following along. For React, Vue, Angular and plain JavaScript. | v7.2.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/fullcalendar-infinite-scroll/releases/latest) |
| **[Git LFS](https://github.com/git-lfs/git-lfs)** | [dehydrate](https://github.com/modjolt/git-lfs-dehydrate) | git lfs dehydrate: turn checked-out LFS files back into pointer files to free disk space, the opposite of git lfs checkout. Modified files are skipped, git status stays clean, and --drop-objects also frees .git/lfs once the commit is on the remote. | v3.8.1 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/git-lfs-dehydrate/releases/latest) |
| **[GraphQL Voyager](https://github.com/APIs-guru/graphql-voyager)** | [export-image](https://github.com/modjolt/graphql-voyager-export-image) | Export GraphQL Voyager's schema graph as a self-contained SVG or a PNG at 1x/2x/4x. | v2.1.0 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[Helm](https://github.com/helm/helm)** | [package-values](https://github.com/modjolt/helm-package-values) | helm package takes --set and --values, so CI can put an image tag into a chart while packaging it, and values.yaml keeps its comments. | v4.3.3 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/helm-package-values/releases/latest) |
| **[Homer](https://github.com/homer-dashboard/homer)** | [collapsible-groups](https://github.com/modjolt/homer-collapsible-groups) | Collapsible service groups in the Homer dashboard, remembered per group; collapsed: true in config. | v26.12.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[HTTPie](https://github.com/httpie/cli)** | [curl-command](https://github.com/modjolt/httpie-to-curl) | Add --curl to any HTTPie command and it prints the same request as a curl command, with logins, saved sessions, forms and files. | 3.2.4 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/httpie-to-curl/releases/latest) |
| **[Jest](https://github.com/jestjs/jest)** | [global-setup-data](https://github.com/modjolt/jest-global-setup-data) | Jest's globalSetup can return JSON data that every test file reads with jest.getGlobalSetupData(), in band and across workers; globalTeardown gets it too. | 30.5.2 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/jest-global-setup-data/releases/latest) |
| **[jq](https://github.com/jqlang/jq)** | [quiet](https://github.com/modjolt/jq-quiet) | jq -q / --quiet, like grep -q: test a value with jq -eq '.key' file.json without printing it. The exit status and error messages stay exactly as without the option. | jq-1.8.2 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/jq-quiet/releases/latest) |
| **[json-server](https://github.com/typicode/json-server)** | [delay](https://github.com/modjolt/json-server-delay) | A `--delay` option (in milliseconds) for json-server v1, removed upstream, to test front ends against a slow API. | v1.0.0-beta.15 | runs natively | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[mermaid-cli](https://github.com/mermaid-js/mermaid-cli)** | [watch](https://github.com/modjolt/mermaid-cli-watch) | mmdc --watch: re-render a Mermaid diagram every time the input file is saved. | 12.2.0 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[Netron](https://github.com/lutzroeder/netron)** | [tensor-heatmap](https://github.com/modjolt/netron-tensor-heatmap) | See a weight tensor as a colour heatmap under its values in Netron's sidebar. | v9.4.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/netron-tensor-heatmap/releases/latest) |
| **[npm-check-updates](https://github.com/raineorshine/npm-check-updates)** | [changelog-links](https://github.com/modjolt/npm-check-updates-changelog-links) | Changelog or release-notes links for each package npm-check-updates wants to upgrade. | v23.1.1 | runs natively | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[nvm](https://github.com/nvm-sh/nvm)** | [node-version-file](https://github.com/modjolt/nvm-node-version-file) | nvm picks the Node.js version from a .node-version file when a project has no .nvmrc. | v0.42.0 | runs natively | not checked yet | **ready**: Mac |
| **[prettier](https://github.com/prettier/prettier)** | [keep-my-code](https://github.com/modjolt/prettier-keep-my-code) | Keep method chains and destructuring on several lines in Prettier, print void tags without a slash, and ignore a range of lines in JavaScript, TypeScript, CSS and HTML. | 3.10.3 | runs natively | not checked yet | **ready**: Mac |
| **[pyenv](https://github.com/pyenv/pyenv)** | [pyproject](https://github.com/modjolt/pyenv-pyproject) | pyenv picks the Python version from pyproject.toml requires-python when a project has no .python-version (opt-in). | v2.9.0 | runs natively | not checked yet | **ready**: Mac |
| **[restic](https://github.com/restic/restic)** | [strip-prefix](https://github.com/modjolt/restic-strip-prefix) | Back up a mounted LVM, ZFS or btrfs snapshot as if it were the live system: restic backup --strip-prefix DIR stores DIR as /, so the next backup finds its parent wherever the snapshot is mounted. | v0.20.0 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/restic-strip-prefix/releases/latest) |
| **[reveal.js](https://github.com/hakimel/reveal.js)** | [default-background](https://github.com/modjolt/revealjs-default-background) | One default background on .slides for every slide in reveal.js; a slide's own background still wins. | 6.0.2 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[SVGOMG](https://github.com/jakearchibald/svgomg)** | [remove-data-attrs](https://github.com/modjolt/svgomg-remove-data-attrs) | A Remove data-* attributes switch in SVGOMG, off by default, for the data-name clutter Illustrator and Figma write. | main@f925656 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[TensorFlow Playground](https://github.com/tensorflow/playground)** | [custom-data](https://github.com/modjolt/playground-custom-data) | Load your own CSV or JSON points into TensorFlow Playground and train on them. | 02469bd | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[TypeScript](https://github.com/microsoft/TypeScript)** | [ignore-blocks](https://github.com/modjolt/typescript-ignore-blocks) | @ts-ignore-start and @ts-ignore-end around a whole block or a group of imports, the same for @ts-expect-error, and @ts-ignore TS2345 to ignore only the errors you name. | v7.0.2 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/typescript-ignore-blocks/releases/latest) |
| **[Uptime Kuma](https://github.com/louislam/uptime-kuma)** | [status-ping-chart](https://github.com/modjolt/uptime-kuma-status-ping-chart) | Opt-in ping charts on Uptime Kuma status pages, with a public endpoint limited to the page's monitors. | 2.5.13 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux |
| **[uv](https://github.com/astral-sh/uv)** | [uv-tasks](https://github.com/modjolt/uv-tasks) | Name your project's commands in pyproject.toml under [tool.uv.tasks] and run them with uv run, with arguments, environment variables and chains. | 0.13.16 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/uv-tasks/releases/latest) |

*On a Mac and On Linux say where the app runs when you add the mod as someone else's mod with ModJolt 0.4.0-rc.6. On a Mac, **runs natively**: the app runs on the Mac and its checks passed there. **runs; its checks do not**: we installed and built it on a Mac and tried the feature there. Its checks need a browser, which ModJolt does not start for someone else's code on a Mac, so ModJolt marks it NOT CHECKED ON THIS MAC. **not a Mac install**: it did not install, build or work when we tried it on a Mac. On Linux, **runs; checked in a Debian VM**: checked in the maintainers' Debian 13 virtual machine, not on hardware. **not checked yet** and **known issue** are explained on the mod's page. **Ready**: checked on at least one of these. Details: [PLATFORMS](docs/PLATFORMS.md).*
<!-- CATALOG:END -->

**More:** [the full catalog with the requests each mod answers](docs/CATALOG.md) · [community mods by topic](https://github.com/search?q=topic%3Amodjolt-mod+is%3Apublic+fork%3Atrue+-user%3Amodjolt&type=repositories) (made by others, not by ModJolt; read a mod's page before you use it) · [reviewed examples](examples/NOTICE.md) for Prettier, fd and Gotify

Official mods are published by ModJolt, not made or endorsed by the apps' projects, and each is for your own local copy of the app.

<a name="early-access"></a>

## What works today

- **Ready-made mods.** Every mod marked ready in [the catalog](#the-catalog) was installed from its public link and built. Each one's proofs fail in the original app and pass with the mod.
- **New mods from one request.** Asked in plain words for a clock in Homer, Claude Code wrote the change and its checks, and ModJolt verified it.
- **Updates.** A mod is kept as its own change with its own checks, so you can move it to a newer version of the app and see whether it still works.
- **Your systems.** Macs with Apple silicon, and Linux with bubblewrap (tested in virtual machines). Windows is not supported yet. [All platforms](docs/PLATFORMS.md)

<a name="built-for-trust-not-blind-execution"></a>

## Built for trust

- **Verified behavior.** "Verified" means a mod's own checks pass against the real app: not a security certification, and not the app's whole test suite.
- **Your consent.** Nothing of someone else's mod runs until you approve it in your own Terminal, after seeing what it changes. That is not a hard barrier against an agent allowed to run any command as you: keep your agent's permission prompts on.
- **Isolation, then your rights.** Approved checks, installs and builds run in the operating system's sandbox (macOS `sandbox-exec`, Linux bubblewrap); if it is not available, nothing runs. The customized app you then open runs with your own rights.
- **Undo is code-only.** Use a fresh copy and disposable data for your first tries.

[Security model and limitations](SECURITY.md) · [Measured evidence and its limits](docs/EVIDENCE.md)

## Coverage

TrendingTech Daily, December 15, 2026: [ModJolt Brings Game-Style 'Vibe Modding' and Red/Green Verification to Everyday Open-Source Apps](https://www.trendingtechdaily.com/dev/modjolt-vibe-modding-open-source-claude-code) ([Hebrew version](https://www.trendingtechdaily.com/he/dev/modjolt-vibe-modding-open-source-claude-code))

<sub>Written by the publication after we contacted them, and labelled AI-assisted there. It describes an earlier release; [What works today](#early-access) has the current status.</sub>

## Docs

[Step by step (QUICKSTART)](docs/QUICKSTART.md) · [Platforms](docs/PLATFORMS.md) · [Upgrade, roll back, uninstall](docs/UPGRADING.md) · [Security](SECURITY.md) · [Full catalog](docs/CATALOG.md) · [The mod format](spec/mod-format.md) · [The guide your agent reads](skill/SKILL.md) · [Changelog](CHANGELOG.md) · Advanced: [CLI-only install](docs/QUICKSTART.md#install-only)

## Tried it? Tell us (two minutes, optional)

- **It worked, or almost:** [report your install](https://github.com/modjolt/modjolt/issues/new?template=it-worked.yml). Real installs are how we learn what works.
- **Stuck:** ask in [Q&A](https://github.com/modjolt/modjolt/discussions/categories/q-a). We answer.
- **Want a feature in an app:** [request a mod](https://github.com/modjolt/modjolt/issues/new?template=mod-idea.yml), or support for [an app or system](https://github.com/modjolt/modjolt/issues/new?template=new-app.yml).
- **Made a mod:** [share it](https://github.com/modjolt/modjolt/issues/new?template=share-mod.yml) or post it in [Show and tell](https://github.com/modjolt/modjolt/discussions/categories/show-and-tell).
- **Contribute:** see [CONTRIBUTING](CONTRIBUTING.md), or [report an issue](https://github.com/modjolt/modjolt/issues).

No ModJolt account, no ModJolt server, no telemetry; ModJolt never calls an AI model itself. ModJolt is an independent open-source project, not affiliated with or endorsed by the apps it modifies. Engine: [Apache-2.0](LICENSE), with [NOTICE](NOTICE). Each mod's code change follows the licence of the app it changes.

---

<p align="center">Vibe coding lets you build software. <strong>Vibe modding lets you make existing software your own.</strong></p>
