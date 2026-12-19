<p align="center"><img src="docs/images/logo.png" width="128" alt="Spacemoji logo"></p>

# Spacemoji

**English** | [简体中文](README.zh-CN.md)

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/hfmchchnghcoecbgjbjnegdjhdhddgjh?label=Chrome%20Web%20Store)](https://chromewebstore.google.com/detail/spacemoji/hfmchchnghcoecbgjbjnegdjhdhddgjh) [![Users](https://img.shields.io/chrome-web-store/users/hfmchchnghcoecbgjbjnegdjhdhddgjh)](https://chromewebstore.google.com/detail/spacemoji/hfmchchnghcoecbgjbjnegdjhdhddgjh)

> One emoji, one Space. Arc-style workspaces for Chrome, with focus mode.

Spacemoji brings Arc / Dia-style **Spaces** to Chrome. Click an emoji in the side panel and the whole browser switches context: your *Study* tabs step aside and your *Work* tabs come back, exactly where you left them.

![Spacemoji: the Coding Space with favorites, pins and open tabs](docs/images/coding.png)

| Switch Spaces with one click | Per-Space color and focus mode |
|---|---|
| ![Shopping Space](docs/images/shopping.png) | ![Space menu with focus mode](docs/images/space-menu.png) |

| Focus mode: off-topic sites are blocked |
|---|
| ![Focus mode block page](docs/images/focus.png) |

## Features

- **Emoji Spaces**: an emoji bar at the bottom of the side panel. One click (or a shortcut) switches Space; the other Spaces' tab groups collapse out of the way.
- **Backed by bookmarks, synced to your phone**: every Space is a Chrome tab group plus a bookmark folder at `Bookmarks Bar › Spaces › 🎮 Name`. Pins are plain bookmarks, so they sync through Chrome Sync and show up on your phone. Bookmarks you add on any device appear in the right Space.
- **Pins with folders**: pin tabs to a Space, organize them into nested folders, and drag and drop to reorder or move them to another Space.
- **Favorites**: Arc-style favorites that are available in every Space (e.g. Gmail, Calendar). They open as Chrome pinned tabs.
- **Focus mode (per Space)**: only the Space's own sites are allowed. Opening anything else shows a block page with three choices: *Go back*, *Open just this once*, or *Add to allowlist*.
- **URL auto-routing (optional, off by default)**: opening a site saved in another Space moves the tab there.
- **No accidental "Delete group" dialogs**: closing the last tab of a Space keeps you in that Space with a fresh blank tab.
- **8 languages**: English, 简体中文, 繁體中文, 日本語, 한국어, Français, Deutsch, Español, including localized emoji search.

## Install

Requires Chrome 116+.

### From the Chrome Web Store (recommended)

Install **[Spacemoji from the Chrome Web Store](https://chromewebstore.google.com/detail/spacemoji/hfmchchnghcoecbgjbjnegdjhdhddgjh)**. Updates are automatic.

### From a GitHub Release

1. Download **`spacemoji-<version>.zip`** from the [latest release](https://github.com/xiaohehu/Spacemoji/releases/latest). Not "Source code".
2. Unzip it and keep the folder somewhere permanent (e.g. Documents). Chrome loads the extension from this folder, so don't delete or move it.
3. Open `chrome://extensions` and turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the unzipped folder (the one that directly contains `manifest.json`).
5. Pin Spacemoji from the puzzle-piece menu, then press <kbd>Alt</kbd>+<kbd>S</kbd> (<kbd>⌥</kbd>+<kbd>S</kbd> on Mac) or click the planet icon to open the side panel.

**Updating:** download the new zip, replace the folder's contents, then click ↻ on the Spacemoji card in `chrome://extensions`. Your Spaces and pins live in bookmarks, so nothing is lost.

**Troubleshooting**
- *"Manifest file is missing or unreadable"*: you picked the wrong folder level; choose the one that contains `manifest.json`.
- *"Disable developer mode extensions" on startup*: expected for manually loaded extensions; dismiss it (don't click Disable).

### From source

1. Clone this repo.
2. In `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the repo folder.

## Usage

| Action | How |
|---|---|
| Switch Space | Click its emoji, or use a shortcut |
| New Space | ＋ on the emoji bar |
| Rename a Space | Double-click the Space name at the top |
| Color / focus mode / delete | Right-click the emoji |
| Pin a tab | **＋ Pin current tab**, or drag a tab into Pins |
| New folder | ＋📂 next to *Pins* |
| Add a favorite | Drag a tab or pin into the favorites row at the top |
| Move to another Space | Drag a pin, folder or tab onto that Space's emoji |
| Settings | Right-click an emoji › *Settings* |

**Shortcuts**: <kbd>Alt</kbd>+<kbd>S</kbd> toggles the side panel. <kbd>Alt</kbd>+<kbd>1</kbd>…<kbd>9</kbd> switches Space while the panel is focused; to switch from anywhere, assign global shortcuts at `chrome://extensions/shortcuts`.

## How it works

```
Bookmarks Bar
└── Spaces
    ├── Gmail              ← favorite (URL directly under "Spaces")
    ├── 📚 Study           ← a Space (folder)
    │   ├── LeetCode       ← pin
    │   └── 📂 Videos      ← pin folder
    └── 🎮 Fun
```

The bookmark tree is the source of truth, so everything survives restarts and syncs across devices. Tab groups are the live view of each Space in the current window.

## Privacy

Spacemoji makes no network requests and collects no data. Everything is stored in your bookmarks and in `chrome.storage` on your device.

Permissions: `bookmarks` (Spaces and pins), `tabs` and `tabGroups` (switching Spaces), `storage` (settings), `sidePanel` (the UI).

## Known limitations

- Extensions can't hide Chrome's tab strip, so tab groups are still visible at the top.
- Chrome may still show its own "Delete group?" dialog in some cases. Tick *Don't ask again* once to silence it.

## Development

Plain ES modules, no build step.

```bash
npm test   # node --test, with fake Chrome APIs in test/fakes.js
```

Rebuild the localized emoji search data:

```bash
node tools/build-emoji-data.mjs <path-to-emoji-picker-element-data> src/vendor/emoji-data
```

## Credits

- [emoji-picker-element](https://github.com/nolanlawson/emoji-picker-element) (Apache-2.0)
- Emoji data from [emoji-picker-element-data](https://github.com/nolanlawson/emoji-picker-element-data) / [emojibase](https://github.com/milesj/emojibase) (Apache-2.0 / MIT)

## License

[MIT](LICENSE) © 2026 Xiaohe
