# The ModJolt catalog

71 official mods for 39 open-source apps. Each one except [Excalidraw gravity](https://github.com/modjolt/excalidraw-gravity) answers a real request from that app's community. Each is verified on the exact app version shown (its check fails on the stock app and passes with the mod), and has a copy-paste install request on its own page.

Official mods are published by ModJolt; they are not made or endorsed by the apps' projects, and verification is not a security review. Community mods live in their authors' own repositories: [browse by topic](https://github.com/search?q=topic%3Amodjolt-mod+is%3Apublic+fork%3Atrue+-user%3Amodjolt&type=repositories).

**70 of 71 mods are ready to use today**: someone else can install them with ModJolt 0.4.0-rc.7, on a Mac, or on Linux as checked in our Debian VM. One is published with its checks and evidence, but is **waiting** for a checked way to install it; it doesn't count as ready until it has one.

**VS Code** &nbsp;<sub>[microsoft/vscode](https://github.com/microsoft/vscode) · 20 mods</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [ui-font](https://github.com/modjolt/vscode-ui-font) | Two settings, workbench.fontFamily and workbench.fontSize, change the font and the size of the whole VS Code interface at once. Code and the terminal keep their own. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-ui-font/releases/latest) | [vscode#519](https://github.com/microsoft/vscode/issues/519) ([answer](https://github.com/microsoft/vscode/issues/519#issuecomment-7783945051)) |
| [mouse-shortcuts](https://github.com/modjolt/vscode-mouse-shortcuts) | Mouse buttons and the wheel in keybindings.json: middle click, side buttons, ctrl+click or any combination can run any VS Code command, and built-in clicks can be turned off. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac | [vscode#3130](https://github.com/microsoft/vscode/issues/3130) ([answer](https://github.com/microsoft/vscode/issues/3130#issuecomment-7813298099)) |
| [view-widths](https://github.com/modjolt/vscode-view-widths) | Give each side bar view its own width in VS Code: workbench.sideBar.viewWidths sets a width per view and a default, workbench.secondarySideBar.viewWidths does the same for the secondary side bar, and workbench.sideBar.rememberWidthPerView keeps the width each view was dragged to. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-view-widths/releases/latest) | [vscode#158603](https://github.com/microsoft/vscode/issues/158603) ([answer](https://github.com/microsoft/vscode/issues/158603#issuecomment-7856872220)) |
| [ext-workspace](https://github.com/modjolt/vscode-workspace-extensions) | Turn extensions off or on per project in VS Code from the workspace settings: extensions.disabledInWorkspace and extensions.enabledInWorkspace, in .vscode/settings.json or a .code-workspace file, honoured only in trusted workspaces. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-workspace-extensions/releases/latest) | [vscode#40239](https://github.com/microsoft/vscode/issues/40239) ([answer](https://github.com/microsoft/vscode/issues/40239#issuecomment-7851545504)) |
| [activity-icon-size](https://github.com/modjolt/vscode-activity-bar-icon-size) | A setting for the size of VS Code's Activity Bar icons, workbench.activityBar.iconSize (12 to 48 px): make them bigger or smaller, with the bar growing to fit, live. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-activity-bar-icon-size/releases/latest) | [vscode#129771](https://github.com/microsoft/vscode/issues/129771) ([answer](https://github.com/microsoft/vscode/issues/129771#issuecomment-7878563138)) |
| [vertical-tabs](https://github.com/modjolt/vscode-vertical-tabs) | Vertical tabs in VS Code: workbench.editor.verticalTabs shows each editor group's tabs in a column on its left, with file icons, the active, preview and unsaved state, close by button or middle click, and a width setting. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-vertical-tabs/releases/latest) | [vscode#108264](https://github.com/microsoft/vscode/issues/108264) ([answer](https://github.com/microsoft/vscode/issues/108264#issuecomment-7897371380)) |
| [macro-recording](https://github.com/modjolt/vscode-macro-recording) | Keyboard macros in VS Code, as in Emacs: Ctrl/Cmd+Shift+Alt+R records what you type and the shortcuts you press in the editor, the same keys stop it, Ctrl/Cmd+Shift+Alt+P plays it, and Macro: Play Repeatedly plays it N times. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-macro-recording/releases/latest) | [vscode#4490](https://github.com/microsoft/vscode/issues/4490) |
| [settings-extends](https://github.com/modjolt/vscode-settings-extends) | "extends" in VS Code's settings.json: user or folder settings extend one or more shared settings files, which apply first; the file's own settings override them, [language] blocks merge, changes apply live. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-settings-extends/releases/latest) | [vscode#15909](https://github.com/microsoft/vscode/issues/15909) |
| [sidebar-autohide](https://github.com/modjolt/vscode-sidebar-autohide) | A primary side bar that hides itself: it opens over the editor (the code does not move) when the pointer rests on the activity bar or a view opens, and hides when you go back to the editor. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-sidebar-autohide/releases/latest) | [vscode#3742](https://github.com/microsoft/vscode/issues/3742) |
| [statusbar-order](https://github.com/modjolt/vscode-statusbar-order) | Drag status bar items with the mouse to another place, on either side; the order is kept in workbench.statusBar.itemOrder and can be written by hand. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-statusbar-order/releases/latest) | [vscode#35744](https://github.com/microsoft/vscode/issues/35744) |
| [toolbar](https://github.com/modjolt/vscode-toolbar) | A toolbar below the title bar with buttons for any commands, with their own icons, ones you pick, or text; set in workbench.toolbar.items. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-toolbar/releases/latest) | [vscode#41309](https://github.com/microsoft/vscode/issues/41309) |
| [tab-stacks](https://github.com/modjolt/vscode-tab-stacks) | Grouped tabs in the tab bar: a name and a colour, collapse to the name and expand, kept per workspace. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-tab-stacks/releases/latest) | [vscode#100335](https://github.com/microsoft/vscode/issues/100335) |
| [parameter-hints-below](https://github.com/modjolt/vscode-parameter-hints-below) | Parameter hints below the cursor, so the code above stays in view: editor.parameterHints.position. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-parameter-hints-below/releases/latest) | [vscode#33752](https://github.com/microsoft/vscode/issues/33752) |
| [find-widget-font](https://github.com/modjolt/vscode-find-widget-font) | A font size and font for the Find and Replace boxes, which grow to fit: editor.find.fontSize, editor.find.fontFamily. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-find-widget-font/releases/latest) | [vscode#101064](https://github.com/microsoft/vscode/issues/101064) |
| [auto-closing-pairs](https://github.com/modjolt/vscode-auto-closing-pairs) | Choose, per language, which pairs close as you type and wrap a selection, such as backticks and asterisks in Markdown: editor.language.autoClosingPairs. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-auto-closing-pairs/releases/latest) | [vscode#38352](https://github.com/microsoft/vscode/issues/38352) |
| [workspace-folder-colors](https://github.com/modjolt/vscode-workspace-folder-colors) | A colour for each folder of a multi-root workspace, tinting its rows in the Explorer and its tabs: workbench.workspaceFolderColors. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-workspace-folder-colors/releases/latest) | [vscode#31308](https://github.com/microsoft/vscode/issues/31308) |
| [task-env-file](https://github.com/modjolt/vscode-task-env-file) | An envFile option for tasks in tasks.json, like launch.json has: the task gets the variables of a .env file. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-task-env-file/releases/latest) | [vscode#36769](https://github.com/microsoft/vscode/issues/36769) |
| [whitespace-selection-trailing](https://github.com/modjolt/vscode-whitespace-selection-trailing) | Whitespace shown in the selection and at the ends of lines, both at once: editor.renderWhitespace "selectionAndTrailing". | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-whitespace-selection-trailing/releases/latest) | [vscode#106697](https://github.com/microsoft/vscode/issues/106697) |
| [suggest-min-word-length](https://github.com/modjolt/vscode-suggest-min-word-length) | Suggestions only after a few typed characters: editor.suggest.minWordLength. Ctrl+Space still shows them at once. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-suggest-min-word-length/releases/latest) | [vscode#204535](https://github.com/microsoft/vscode/issues/204535) |
| [command-center-width](https://github.com/modjolt/vscode-command-center-width) | A width setting for the Command Center in the title bar, so a long window title fits: window.commandCenterWidth. | 1.151.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/vscode-command-center-width/releases/latest) | [vscode#174616](https://github.com/microsoft/vscode/issues/174616) |

**Excalidraw** &nbsp;<sub>[excalidraw/excalidraw](https://github.com/excalidraw/excalidraw) · 7 mods</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [dot-grid](https://github.com/modjolt/excalidraw-dot-grid) | Dot-grid paper instead of grid lines, switchable from Excalidraw's own menu. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [excalidraw#6773](https://github.com/excalidraw/excalidraw/issues/6773) ([answer](https://github.com/excalidraw/excalidraw/issues/6773#issuecomment-7650276803)) |
| [iso-dot-grid](https://github.com/modjolt/excalidraw-isometric-grid) | Isometric dot paper for sketching 3D boxes and isometric diagrams. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | — |
| [arrowhead-size](https://github.com/modjolt/excalidraw-arrowhead-size) | Small / Medium / Large arrowheads per arrow, from the properties panel; Medium is stock; saved in the drawing. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [excalidraw#6712](https://github.com/excalidraw/excalidraw/issues/6712) ([answer](https://github.com/excalidraw/excalidraw/issues/6712#issuecomment-7650276230)) |
| [paste-table](https://github.com/modjolt/excalidraw-paste-table) | Paste cells copied from a spreadsheet (Google Sheets, Excel) as a grouped hand-drawn table; chart pasting, text and elements unchanged. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [excalidraw#3762](https://github.com/excalidraw/excalidraw/issues/3762) ([answer](https://github.com/excalidraw/excalidraw/issues/3762#issuecomment-7650276464)), [excalidraw#4847](https://github.com/excalidraw/excalidraw/issues/4847) ([answer](https://github.com/excalidraw/excalidraw/issues/4847#issuecomment-7802689017)) |
| [corner-roundness](https://github.com/modjolt/excalidraw-corner-radius) | Small, medium or large corner radius for round rectangles, per rectangle. | v0.18.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [excalidraw#3600](https://github.com/excalidraw/excalidraw/issues/3600) ([answer](https://github.com/excalidraw/excalidraw/issues/3600#issuecomment-7650337046)) |
| [gravity](https://github.com/modjolt/excalidraw-gravity) | Drawings obey gravity: shapes fall and stack, arrows hang like ropes, locked shapes hold still, and undo puts it all back. | v0.18.1 | runs; its checks do not | not checked yet | **ready**: Mac | — |
| [pen-side-button-eraser](https://github.com/modjolt/excalidraw-pen-side-button) | Hold a pen's side button to erase in Excalidraw, let go to get your tool back. | v0.18.1 | not checked yet | not checked yet | waiting | [excalidraw#5166](https://github.com/excalidraw/excalidraw/issues/5166) ([answer](https://github.com/excalidraw/excalidraw/issues/5166#issuecomment-7877176376)) |

**Swagger UI** &nbsp;<sub>[swagger-api/swagger-ui](https://github.com/swagger-api/swagger-ui) · 5 mods</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [oauth-scopes](https://github.com/modjolt/swagger-ui-oauth-scopes) | The OAuth scopes each operation requires, shown next to its padlock in Swagger UI. | v5.36.0 | runs; its checks do not | known issue | **ready**: Mac | [swagger-ui#5062](https://github.com/swagger-api/swagger-ui/issues/5062) ([answer](https://github.com/swagger-api/swagger-ui/issues/5062#issuecomment-7654951443)) |
| [variant-examples](https://github.com/modjolt/swagger-ui-variant-examples) | An example for every oneOf and anyOf variant in Swagger UI, in responses and request bodies, with a menu to choose. | v5.36.0 | runs natively | not checked yet | **ready**: Mac | [swagger-ui#3803](https://github.com/swagger-api/swagger-ui/issues/3803) ([answer](https://github.com/swagger-api/swagger-ui/issues/3803#issuecomment-7801113221)), [swagger-ui#10765](https://github.com/swagger-api/swagger-ui/issues/10765) |
| [model-links](https://github.com/modjolt/swagger-ui-model-links) | Deep links to schemas in Swagger UI: a URL per schema and a jump icon next to every $ref type. | v5.36.0 | runs; its checks do not | known issue | **ready**: Mac | [swagger-ui#1369](https://github.com/swagger-api/swagger-ui/issues/1369) ([answer](https://github.com/swagger-api/swagger-ui/issues/1369#issuecomment-7655726250)) |
| [example-placeholders](https://github.com/modjolt/swagger-ui-example-placeholders) | Parameter examples show as placeholders in Try it out instead of being sent as values; defaults still fill in. | v5.36.0 | runs; its checks do not | known issue | **ready**: Mac | [swagger-ui#5776](https://github.com/swagger-api/swagger-ui/issues/5776) ([answer](https://github.com/swagger-api/swagger-ui/issues/5776#issuecomment-7661045779)) |
| [lock-icon](https://github.com/modjolt/swagger-ui-lock-icon) | Swagger UI padlocks closed until you authorize, open after, like a real lock. | v5.36.0 | runs; its checks do not | known issue | **ready**: Mac | [swagger-ui#4402](https://github.com/swagger-api/swagger-ui/issues/4402) ([answer](https://github.com/swagger-api/swagger-ui/issues/4402#issuecomment-7825188076)) |

**CyberChef** &nbsp;<sub>[gchq/CyberChef](https://github.com/gchq/CyberChef) · 3 mods</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [brotli](https://github.com/modjolt/cyberchef-brotli) | Brotli Compress and Brotli Decompress operations in CyberChef, lazily loaded. | v11.7.0 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [CyberChef#914](https://github.com/gchq/CyberChef/issues/914) ([answer](https://github.com/gchq/CyberChef/issues/914#issuecomment-7654742034)) |
| [zstd](https://github.com/modjolt/cyberchef-zstd) | Zstd Compress and Decompress operations in CyberChef, with Detect File Type and Magic support. | v11.7.0 | runs; its checks do not | not checked yet | **ready**: Mac | [CyberChef#1470](https://github.com/gchq/CyberChef/issues/1470) ([answer](https://github.com/gchq/CyberChef/issues/1470#issuecomment-7657629493)) |
| [svg](https://github.com/modjolt/cyberchef-svg-render) | Render Image shows SVG safely (as an image, no scripts run), with an optional background. | v11.7.0 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [CyberChef#1393](https://github.com/gchq/CyberChef/issues/1393) ([answer](https://github.com/gchq/CyberChef/issues/1393#issuecomment-7661486025)) |

**Element** &nbsp;<sub>[element-hq/element-web](https://github.com/element-hq/element-web) · 2 mods</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [account-notification-sound](https://github.com/modjolt/element-account-notification-sound) | One notification sound for the whole Element account: choose it once in Settings > Notifications. | v1.12.38 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/element-account-notification-sound/releases/latest) | [element-web#5891](https://github.com/element-hq/element-web/issues/5891) ([answer](https://github.com/element-hq/element-web/issues/5891#issuecomment-7878312171)) |
| [sidebar-favourites-people](https://github.com/modjolt/element-sidebar-favourites-people) | Favourites and People back in Element's space bar, each with an unread badge: Settings > Sidebar. | v1.12.38 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/element-sidebar-favourites-people/releases/latest) | [element-web#30861](https://github.com/element-hq/element-web/issues/30861) ([answer](https://github.com/element-hq/element-web/issues/30861#issuecomment-7904877160)) |

**AdGuard Home** &nbsp;<sub>[AdguardTeam/AdGuardHome](https://github.com/AdguardTeam/AdGuardHome) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [rewrite-ttl](https://github.com/modjolt/adguardhome-rewrite-ttl) | DNS rewrites get their own TTL, for example 300 seconds, so devices stop asking again every 10 seconds, while blocked answers keep their short TTL. | v1.0.2 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/adguardhome-rewrite-ttl/releases/latest) | [AdGuardHome#1518](https://github.com/AdguardTeam/AdGuardHome/issues/1518) ([answer](https://github.com/AdguardTeam/AdGuardHome/issues/1518#issuecomment-7837780786)) |

**Atuin** &nbsp;<sub>[atuinsh/atuin](https://github.com/atuinsh/atuin) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [up-inline](https://github.com/modjolt/atuin-up-inline) | Atuin's up arrow, the classic way: with up_arrow_inline = true, Up and Down step through Atuin history on the command line itself (prefix = what you typed), instead of opening the full-screen search. zsh and bash. | v18.29.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/atuin-up-inline/releases/latest) | [atuin#798](https://github.com/atuinsh/atuin/issues/798) ([answer](https://github.com/atuinsh/atuin/issues/798#issuecomment-7851558861)) |

**AWS CLI** &nbsp;<sub>[aws/aws-cli](https://github.com/aws/aws-cli) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [config-d](https://github.com/modjolt/aws-cli-config-d) | Keep AWS profiles in separate files in ~/.aws/config.d/, one per organization or team, and the AWS CLI reads them all as part of ~/.aws/config. | 2.44.3 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/aws-cli-config-d/releases/latest) | [aws-cli#9036](https://github.com/aws/aws-cli/issues/9036) ([answer](https://github.com/aws/aws-cli/issues/9036#issuecomment-7837781229)) |

**Backrest** &nbsp;<sub>[garethgeorge/backrest](https://github.com/garethgeorge/backrest) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [restore-original](https://github.com/modjolt/backrest-restore-original) | Restore files from a Backrest snapshot straight back to where they were backed up, with an overwrite mode you choose: keep, replace if older, replace if changed, or always replace. | v1.15.1 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/backrest-restore-original/releases/latest) | [backrest#118](https://github.com/garethgeorge/backrest/issues/118) ([answer](https://github.com/garethgeorge/backrest/issues/118#issuecomment-7838082359)) |

**ChartDB** &nbsp;<sub>[chartdb/chartdb](https://github.com/chartdb/chartdb) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [comments-on-diagram](https://github.com/modjolt/chartdb-table-comments) | Table and column comments written on the ChartDB diagram (and in image exports). | v1.21.0 | runs; its checks do not | not checked yet | **ready**: Mac | [chartdb#186](https://github.com/chartdb/chartdb/issues/186) ([answer](https://github.com/chartdb/chartdb/issues/186#issuecomment-7650286081)) |

**commitizen** &nbsp;<sub>[commitizen/cz-cli](https://github.com/commitizen/cz-cli) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [hook-first](https://github.com/modjolt/cz-cli-hook-first) | Run the git pre-commit hook before the commitizen prompt, so a failing hook doesn't discard your message. | v6.1.0 | runs natively | runs; checked in a Debian VM | **ready**: Mac, Linux | [cz-cli#604](https://github.com/commitizen/cz-cli/issues/604) ([answer](https://github.com/commitizen/cz-cli/issues/604#issuecomment-7669333529)) |

**cryptii** &nbsp;<sub>[cryptii/cryptii](https://github.com/cryptii/cryptii) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [base58](https://github.com/modjolt/cryptii-base58) | Base58 and Base58Check encoding in cryptii, with Bitcoin, Flickr, Ripple or custom alphabets. | v4.0.11 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [cryptii#96](https://github.com/cryptii/cryptii/issues/96) ([answer](https://github.com/cryptii/cryptii/issues/96#issuecomment-7667970796)) |

**desktop** &nbsp;<sub>[desktop/desktop](https://github.com/desktop/desktop) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [history-graph](https://github.com/modjolt/desktop-history-graph) | A commit graph beside the commits in GitHub Desktop's History: a lane for the main line, a lane and colour for each branch, a line from every commit to its parents. A setting in Appearance turns it off. | release-4.0.1 | runs natively | known issue | **ready**: Mac, and a [download](https://github.com/modjolt/desktop-history-graph/releases/latest) | [desktop#9452](https://github.com/desktop/desktop/issues/9452) ([answer](https://github.com/desktop/desktop/issues/9452#issuecomment-7864548840)) |

**Docusaurus** &nbsp;<sub>[facebook/docusaurus](https://github.com/facebook/docusaurus) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [code-wrap-default](https://github.com/modjolt/docusaurus-code-wrap-default) | A site-wide option to wrap Docusaurus code blocks by default, keeping the per-block toggle. | v3.10.2 | runs; its checks do not | not checked yet | **ready**: Mac | [docusaurus#7875](https://github.com/meta/docusaurus/issues/7875) |

**fd** &nbsp;<sub>[sharkdp/fd](https://github.com/sharkdp/fd) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [config-file](https://github.com/modjolt/fd-config-file) | fd reads default options from a config file named by FD_CONFIG_PATH (opt-in); the command line wins and --no-config skips it. | v10.5.2 | runs natively | not checked yet | **ready**: Mac | [fd#362](https://github.com/sharkdp/fd/issues/362) |

**Flame** &nbsp;<sub>[pawelmalak/flame](https://github.com/pawelmalak/flame) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [simple-icons](https://github.com/modjolt/flame-simple-icons) | Brand icons from Simple Icons (si:github) for Flame apps and bookmarks, drawn like its Material Design icons. | v2.4.0 | runs; its checks do not | not checked yet | **ready**: Mac | [flame#364](https://github.com/pawelmalak/flame/issues/364) ([answer](https://github.com/pawelmalak/flame/issues/364#issuecomment-7654950478)) |

**FullCalendar** &nbsp;<sub>[fullcalendar/fullcalendar](https://github.com/fullcalendar/fullcalendar) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [infinite-month](https://github.com/modjolt/fullcalendar-infinite-scroll) | A month calendar that scrolls on without an end, in both directions, with the title following along. For React, Vue, Angular and plain JavaScript. | v7.2.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/fullcalendar-infinite-scroll/releases/latest) | [fullcalendar#2276](https://github.com/fullcalendar/fullcalendar/issues/2276) ([answer](https://github.com/fullcalendar/fullcalendar/issues/2276#issuecomment-7822684569)) |

**Git LFS** &nbsp;<sub>[git-lfs/git-lfs](https://github.com/git-lfs/git-lfs) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [dehydrate](https://github.com/modjolt/git-lfs-dehydrate) | git lfs dehydrate: turn checked-out LFS files back into pointer files to free disk space, the opposite of git lfs checkout. Modified files are skipped, git status stays clean, and --drop-objects also frees .git/lfs once the commit is on the remote. | v3.8.1 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/git-lfs-dehydrate/releases/latest) | [git-lfs#1189](https://github.com/git-lfs/git-lfs/issues/1189) ([answer](https://github.com/git-lfs/git-lfs/issues/1189#issuecomment-7839459449)) |

**GraphQL Voyager** &nbsp;<sub>[APIs-guru/graphql-voyager](https://github.com/APIs-guru/graphql-voyager) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [export-image](https://github.com/modjolt/graphql-voyager-export-image) | Export GraphQL Voyager's schema graph as a self-contained SVG or a PNG at 1x/2x/4x. | v2.1.0 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [graphql-voyager#62](https://github.com/APIs-guru/graphql-voyager/issues/62) ([answer](https://github.com/APIs-guru/graphql-voyager/issues/62#issuecomment-7661862916)) |

**Helm** &nbsp;<sub>[helm/helm](https://github.com/helm/helm) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [package-values](https://github.com/modjolt/helm-package-values) | helm package takes --set and --values, so CI can put an image tag into a chart while packaging it, and values.yaml keeps its comments. | v4.3.3 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/helm-package-values/releases/latest) | [helm#3141](https://github.com/helm/helm/issues/3141) ([answer](https://github.com/helm/helm/issues/3141#issuecomment-7822095586)) |

**Homer** &nbsp;<sub>[homer-dashboard/homer](https://github.com/homer-dashboard/homer) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [collapsible-groups](https://github.com/modjolt/homer-collapsible-groups) | Collapsible service groups in the Homer dashboard, remembered per group; collapsed: true in config. | v26.12.1 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [homer#161](https://github.com/homer-dashboard/homer/issues/161) ([answer](https://github.com/homer-dashboard/homer/issues/161#issuecomment-7654325817)) |

**HTTPie** &nbsp;<sub>[httpie/cli](https://github.com/httpie/cli) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [curl-command](https://github.com/modjolt/httpie-to-curl) | Add --curl to any HTTPie command and it prints the same request as a curl command, with logins, saved sessions, forms and files. | 3.2.4 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/httpie-to-curl/releases/latest) | [cli#325](https://github.com/httpie/cli/issues/325) ([answer](https://github.com/httpie/cli/issues/325#issuecomment-7819158631)) |

**Jest** &nbsp;<sub>[jestjs/jest](https://github.com/jestjs/jest) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [global-setup-data](https://github.com/modjolt/jest-global-setup-data) | Jest's globalSetup can return JSON data that every test file reads with jest.getGlobalSetupData(), in band and across workers; globalTeardown gets it too. | 30.5.2 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/jest-global-setup-data/releases/latest) | [jest#7184](https://github.com/jestjs/jest/issues/7184) ([answer](https://github.com/jestjs/jest/issues/7184#issuecomment-7851932716)) |

**jq** &nbsp;<sub>[jqlang/jq](https://github.com/jqlang/jq) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [quiet](https://github.com/modjolt/jq-quiet) | jq -q / --quiet, like grep -q: test a value with jq -eq '.key' file.json without printing it. The exit status and error messages stay exactly as without the option. | jq-1.8.2 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/jq-quiet/releases/latest) | [jq#1225](https://github.com/jqlang/jq/issues/1225) ([answer](https://github.com/jqlang/jq/issues/1225#issuecomment-7839089137)) |

**json-server** &nbsp;<sub>[typicode/json-server](https://github.com/typicode/json-server) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [delay](https://github.com/modjolt/json-server-delay) | A `--delay` option (in milliseconds) for json-server v1, removed upstream, to test front ends against a slow API. | v1.0.0-beta.15 | runs natively | runs; checked in a Debian VM | **ready**: Mac, Linux | [json-server#1545](https://github.com/typicode/json-server/issues/1545) ([answer](https://github.com/typicode/json-server/issues/1545#issuecomment-7657372190)), [json-server#1534](https://github.com/typicode/json-server/issues/1534) |

**mermaid-cli** &nbsp;<sub>[mermaid-js/mermaid-cli](https://github.com/mermaid-js/mermaid-cli) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [watch](https://github.com/modjolt/mermaid-cli-watch) | mmdc --watch: re-render a Mermaid diagram every time the input file is saved. | 12.2.0 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [mermaid-cli#930](https://github.com/mermaid-js/mermaid-cli/issues/930) ([answer](https://github.com/mermaid-js/mermaid-cli/issues/930#issuecomment-7670475343)), [mermaid-cli#1011](https://github.com/mermaid-js/mermaid-cli/issues/1011) |

**Netron** &nbsp;<sub>[lutzroeder/netron](https://github.com/lutzroeder/netron) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [tensor-heatmap](https://github.com/modjolt/netron-tensor-heatmap) | See a weight tensor as a colour heatmap under its values in Netron's sidebar. | v9.4.0 | runs; its checks do not | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/netron-tensor-heatmap/releases/latest) | [netron#65](https://github.com/lutzroeder/netron/issues/65) ([answer](https://github.com/lutzroeder/netron/issues/65#issuecomment-7657682534)) |

**nginx-proxy-manager** &nbsp;<sub>[NginxProxyManager/nginx-proxy-manager](https://github.com/NginxProxyManager/nginx-proxy-manager) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [backup-restore](https://github.com/modjolt/nginx-proxy-manager-backup) | Settings > Backup: download every proxy host, redirection, 404 host, stream and access list as one file, and restore it on another server from the web UI. | v2.17.1 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/nginx-proxy-manager-backup/releases/latest) | [nginx-proxy-manager#168](https://github.com/NginxProxyManager/nginx-proxy-manager/issues/168) |

**npm-check-updates** &nbsp;<sub>[raineorshine/npm-check-updates](https://github.com/raineorshine/npm-check-updates) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [changelog-links](https://github.com/modjolt/npm-check-updates-changelog-links) | Changelog or release-notes links for each package npm-check-updates wants to upgrade. | v23.1.1 | runs natively | runs; checked in a Debian VM | **ready**: Mac, Linux | [npm-check-updates#570](https://github.com/raineorshine/npm-check-updates/issues/570) ([answer](https://github.com/raineorshine/npm-check-updates/issues/570#issuecomment-7670053767)) |

**nvm** &nbsp;<sub>[nvm-sh/nvm](https://github.com/nvm-sh/nvm) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [node-version-file](https://github.com/modjolt/nvm-node-version-file) | nvm picks the Node.js version from a .node-version file when a project has no .nvmrc. | v0.42.0 | runs natively | not checked yet | **ready**: Mac | [nvm#794](https://github.com/nvm-sh/nvm/issues/794) |

**prettier** &nbsp;<sub>[prettier/prettier](https://github.com/prettier/prettier) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [keep-my-code](https://github.com/modjolt/prettier-keep-my-code) | Keep method chains and destructuring on several lines in Prettier, print void tags without a slash, and ignore a range of lines in JavaScript, TypeScript, CSS and HTML. | 3.10.3 | runs natively | not checked yet | **ready**: Mac | [prettier#5246](https://github.com/prettier/prettier/issues/5246) ([answer](https://github.com/prettier/prettier/issues/5246#issuecomment-7823545160)), [prettier#5287](https://github.com/prettier/prettier/issues/5287), [prettier#7884](https://github.com/prettier/prettier/issues/7884) ([answer](https://github.com/prettier/prettier/issues/7884#issuecomment-7802404359)), [prettier#2550](https://github.com/prettier/prettier/issues/2550) |

**pyenv** &nbsp;<sub>[pyenv/pyenv](https://github.com/pyenv/pyenv) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [pyproject](https://github.com/modjolt/pyenv-pyproject) | pyenv picks the Python version from pyproject.toml requires-python when a project has no .python-version (opt-in). | v2.9.0 | runs natively | not checked yet | **ready**: Mac | [pyenv#1233](https://github.com/pyenv/pyenv/issues/1233) ([answer](https://github.com/pyenv/pyenv/issues/1233#issuecomment-7674445078)) |

**restic** &nbsp;<sub>[restic/restic](https://github.com/restic/restic) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [strip-prefix](https://github.com/modjolt/restic-strip-prefix) | Back up a mounted LVM, ZFS or btrfs snapshot as if it were the live system: restic backup --strip-prefix DIR stores DIR as /, so the next backup finds its parent wherever the snapshot is mounted. | v0.20.0 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/restic-strip-prefix/releases/latest) | [restic#2092](https://github.com/restic/restic/issues/2092) ([answer](https://github.com/restic/restic/issues/2092#issuecomment-7838915342)) |

**reveal.js** &nbsp;<sub>[hakimel/reveal.js](https://github.com/hakimel/reveal.js) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [default-background](https://github.com/modjolt/revealjs-default-background) | One default background on .slides for every slide in reveal.js; a slide's own background still wins. | 6.0.2 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [reveal.js#1227](https://github.com/hakimel/reveal.js/issues/1227) ([answer](https://github.com/hakimel/reveal.js/issues/1227#issuecomment-7659888620)) |

**SVGOMG** &nbsp;<sub>[jakearchibald/svgomg](https://github.com/jakearchibald/svgomg) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [remove-data-attrs](https://github.com/modjolt/svgomg-remove-data-attrs) | A Remove data-* attributes switch in SVGOMG, off by default, for the data-name clutter Illustrator and Figma write. | main@f925656 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [svgomg#154](https://github.com/jakearchibald/svgomg/issues/154) ([answer](https://github.com/jakearchibald/svgomg/issues/154#issuecomment-7655422070)) |

**TensorFlow Playground** &nbsp;<sub>[tensorflow/playground](https://github.com/tensorflow/playground) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [custom-data](https://github.com/modjolt/playground-custom-data) | Load your own CSV or JSON points into TensorFlow Playground and train on them. | 02469bd | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [playground#119](https://github.com/tensorflow/playground/issues/119) ([answer](https://github.com/tensorflow/playground/issues/119#issuecomment-7667970632)) |

**TypeScript** &nbsp;<sub>[microsoft/TypeScript](https://github.com/microsoft/TypeScript) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [ignore-blocks](https://github.com/modjolt/typescript-ignore-blocks) | @ts-ignore-start and @ts-ignore-end around a whole block or a group of imports, the same for @ts-expect-error, and @ts-ignore TS2345 to ignore only the errors you name. | v7.0.2 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/typescript-ignore-blocks/releases/latest) | [TypeScript#19573](https://github.com/microsoft/TypeScript/issues/19573) ([answer](https://github.com/microsoft/TypeScript/issues/19573#issuecomment-7819316096)), [TypeScript#19139](https://github.com/microsoft/TypeScript/issues/19139) |

**Uptime Kuma** &nbsp;<sub>[louislam/uptime-kuma](https://github.com/louislam/uptime-kuma) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [status-ping-chart](https://github.com/modjolt/uptime-kuma-status-ping-chart) | Opt-in ping charts on Uptime Kuma status pages, with a public endpoint limited to the page's monitors. | 2.5.13 | runs; its checks do not | runs; checked in a Debian VM | **ready**: Mac, Linux | [uptime-kuma#637](https://github.com/louislam/uptime-kuma/issues/637) |

**uv** &nbsp;<sub>[astral-sh/uv](https://github.com/astral-sh/uv) · 1 mod</sub>

| Mod | What you get | Verified on | On a Mac | On Linux | Ready | Requested in |
|---|---|---|---|---|---|---|
| [uv-tasks](https://github.com/modjolt/uv-tasks) | Name your project's commands in pyproject.toml under [tool.uv.tasks] and run them with uv run, with arguments, environment variables and chains. | 0.13.16 | runs natively | not checked yet | **ready**: Mac, and a [download](https://github.com/modjolt/uv-tasks/releases/latest) | [uv#5903](https://github.com/astral-sh/uv/issues/5903) |

*On a Mac and On Linux say where the app runs when you add the mod as someone else's mod with ModJolt 0.4.0-rc.7. On a Mac, **runs natively**: the app runs on the Mac and its checks passed there. **runs; its checks do not**: we installed and built it on a Mac and tried the feature there. Its checks need a browser, which ModJolt does not start for someone else's code on a Mac, so ModJolt marks it NOT CHECKED ON THIS MAC. **not a Mac install**: it did not install, build or work when we tried it on a Mac. On Linux, **runs; checked in a Debian VM**: checked in the maintainers' Debian 13 virtual machine, not on hardware. **not checked yet** and **known issue** are explained on the mod's page. **Ready**: checked on at least one of these. Details: [PLATFORMS](PLATFORMS.md).*

---

[← Back to ModJolt](../README.md) · [Make your own](../README.md#make-your-own)
