# Mozilla reviewer notes

**Platform:** Firefox desktop 140 or later. Do not select Firefox for Android. No account, payment, or external service is required.

## What it does

Keyboard Navigator starts paused. On an ordinary HTTP(S) page, Alt+Shift+K (Option+Shift+K on macOS) turns navigation on across tabs and turns it off again. It does not change default Firefox settings or shortcuts. Regular text fields keep their normal keys.

## Permissions and data

- **Ordinary HTTP(S) pages:** the content script locates visible controls and draws link labels only when requested; it also handles navigation shortcuts. It does not run on restricted Firefox pages.
- **Tabs:** the extension queries open tabs in the source window when the user opens tab search. It displays their titles and hostnames in a separate, extension-owned popup and activates a tab only after selection. It does not read browsing history.
- **Clipboard write:** writes the selected HTTP(S) link address only when the user chooses Copy, and never reads the clipboard.
- **Storage:** shortcuts stay in local extension storage; the on/off state stays in session storage. Tab titles, search terms, page content, and keystrokes are not persisted or transmitted. The manifest declares no data collection. Ordinary link activation still navigates Firefox to the selected destination.

## Test it

1. Open the extension toolbar menu and choose **Open practice page**. Use Option/Alt+Shift+K to enable Navigator.
2. Follow the practice instructions for **f** hints, **i** text-field focus, **d/u** scrolling, and **?** help. Press **Esc** to close.
3. Use **Shift+F**, the practice link’s label, and **N** or **C** to open a background tab or copy the URL. **Enter** opens normally.
4. Open two ordinary webpages. From either one, press **Shift+T** to open the extension popup, type part of the other tab’s title or hostname, and press **Enter**. Test **Esc** from the popup to close without changing tabs.
5. Verify **Shift+H / Shift+L** for history and edit a shortcut in the extension settings.

6. On an ordinary web page with an in-page video or image gallery, press **F**. Visible site media controls, including supported controls in nested author shadow roots, get hints. Selecting a **Video** hint opens the extension's local play/pause, mute and seek controls. This version adds no permissions, media requests, collection, or cross-frame access.

## Source and packaging

No bundler, generated code, dependencies, or minification. The ZIP contains the files in the repository’s `extension/` directory at the matching release tag. To reproduce: `(cd extension && zip -r ../firefox-keyboard-navigator.zip .)`. The source files inside the ZIP are the original files. Tests and these reviewer notes stay outside the package.
