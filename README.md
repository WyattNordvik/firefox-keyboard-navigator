# Firefox Keyboard Navigator

Skip the parade of Tab presses. Show letter hints on the links and controls already visible on a page, navigate by screenfuls, and repeat. Built especially for dense sites like YouTube, but it runs on ordinary web pages.

## Start here

1. On a normal web page, press **Alt+Shift+K** (Option+Shift+K on Mac) to enable navigation across open and new web tabs. Press it again to pause everywhere. The choice lasts until Firefox restarts.
2. Press **F** to see mint labels, then type one. This can open a link, click a button, or focus a form control. The extension does not submit forms directly.
3. Use **J/K** to scroll, **D/U** to move by screenfuls, and **F** again to pick something farther down.
4. Press **?** for the in-page shortcut guide. **Escape** dismisses the guide or hints.

| Default | Action |
|---|---|
| Alt+Shift+K | Toggle navigation across open and new web tabs |
| f | Show visible link and control hints |
| Shift+F | Show fresh link action hints |
| Shift+H / Shift+L | Go back / forward in the current tab |
| j / k | Scroll down / up |
| d / u | Scroll down / up a screen |
| g / Shift+g | Top / bottom |
| i | Pick a visible text field |
| ? | Show the shortcut guide |
| Esc | Dismiss the active overlay |
| Shift+T | Search tabs in this window by title or site |

Open the toolbar button or the extension's preferences to view and rebind the single-key commands or open an interactive practice page. Capital letters use Shift. The global toggle and Escape are fixed. Normal typing in editable fields is unaffected. The extension skips Ctrl, Command, and Alt shortcuts, except for its own toggle. Pause to return single keys to the site (e.g. YouTube's native **K** for play/pause).

For link actions, use **Shift+F** and type a label. Choose **Enter** to open normally, **N** for a background tab without switching away, or **C** to copy its address. **Escape** closes the menu. Link actions apply to ordinary HTTP and HTTPS links.

With Navigator on, **Shift+T** opens an extension-owned window to search visible tabs in the source window. Type to filter, use the arrow keys to choose, and press **Enter** to switch or **Esc** to close. It replaces the preview’s Option-number aliases; Firefox’s native shortcuts are unchanged.

Gallery buttons and site player controls can also get hints when visible, including controls inside supported web components. A mint **Video** hint opens a keyboard menu for an in-page video: Enter plays or pauses, M mutes or unmutes, Left/Right seek five seconds when seekable, Tab moves through controls, and Escape closes the menu.

## Installation

For Firefox desktop 140+, download the Mozilla-signed XPI from [GitHub Releases](https://github.com/WyattNordvik/firefox-keyboard-navigator/releases). Open `about:addons`, choose **Install Add-on From File** in the gear menu, then select the XPI. Signed installations survive Firefox restarts. To update a self-distributed install, install the newer signed XPI over the old one; GitHub releases are not an automatic update channel.

For development, use **Load Temporary Add-on** at `about:debugging#/runtime/this-firefox` and select `extension/manifest.json`. Temporary installs are removed on restart.

## Permissions and limits

- It runs a content script on HTTP and HTTPS pages to find visible page targets and place hint labels. The permission applies to ordinary sites broadly so it can work without a toolbar click on each one. It uses the tabs permission to read titles and site names of open tabs in the current window when you open the picker. The picker runs in its own extension window, not in the website. It does not read browsing history, persist tab data, or send it anywhere.
- Clipboard permission only writes a link address when you choose Copy. It never reads the clipboard.
- Stores your shortcut choices locally, and the enabled/paused state for the Firefox session. No telemetry, remote dependencies, requests initiated by the extension, recorded keys, or page content storage. Opening a hint that points to a link still navigates normally.
- It cannot run on Firefox internal pages, Mozilla's restricted pages or the built-in PDF viewer. It does not traverse embedded frames, or recognize unlabeled controls that expose no standard focus/click semantics. It only hints currently visible targets; it does not index the rest of the page. Some custom sites or OS-level shortcuts may conflict.
- Browser-native address bar, Tab, and find shortcuts work as usual when overlays are dismissed. Keep the extension paused where site single-key controls are preferable.

## Desktop submission

See [Mozilla reviewer notes](MOZILLA-REVIEW.md). This release is for desktop Firefox; do not select Android when submitting it.

## Development

No dependencies to install. Run `node --test tests/*.test.cjs` from the repository root. To create an unsigned ZIP for submission, run `(cd extension && zip -r ../firefox-keyboard-navigator.zip .)`. Only the files inside `extension/` belong in the add-on package.
