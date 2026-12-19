# Chrome Web Store listing — Spacemoji

## Upload
`./tools/pack.sh` → `dist/spacemoji-<version>.zip` (manifest, _locales, icons, src only). Bump `version` in manifest.json before each new upload.

## Assets (this folder)
- Screenshots 1280×800: `screenshot-1-coding.png` … `screenshot-5-entertainment.png`
- Small promo tile 440×280: `promo-small-440x280.png`
- Store icon 128×128: `../../icons/icon-128.png`

## Category
Productivity › Tools (or Workflow & Planning)

## Description (English)
One emoji, one Space. Spacemoji brings emoji-powered Spaces to Chrome.

Click an emoji in the side panel and the whole browser switches context: your Study tabs step aside, your Work tabs come back exactly where you left them.

• Emoji Spaces — one click or shortcut switches Space; other Spaces' tab groups collapse out of the way.
• Synced to your phone — every Space is a tab group plus a bookmark folder (Bookmarks Bar › Spaces). Pins are plain bookmarks, so they sync with Chrome Sync.
• Pins with folders — organize pinned sites into nested folders, drag and drop between Spaces.
• Favorites — sites like Gmail or Calendar that stay available in every Space.
• Focus mode — per Space. Off-topic sites are blocked, with "Back", "Just this once" or "Add to allowlist".
• Optional auto-routing — open a saved site and its tab moves to the right Space.
• 8 languages: English, 简体中文, 繁體中文, 日本語, 한국어, Français, Deutsch, Español.

Private by design: no accounts, no servers, no tracking. Everything stays in your bookmarks and on your device.

Open source: https://github.com/xiaohehu/Spacemoji

## 描述（简体中文）
一个 emoji，一个 Space。Spacemoji 把 emoji 驱动的 Space 带到 Chrome。

在侧边栏点一下 emoji，整个浏览器就切换场景：「学习」的标签收起，「工作」的标签原样回来。

• Emoji Space：点一下或用快捷键切换，其他 Space 的标签组自动折叠。
• 同步到手机：每个 Space = 标签组 + 书签文件夹（书签栏 › Spaces），固定网页就是普通书签，随 Chrome 同步。
• 固定网页 + 子文件夹：多层整理，可拖到其他 Space。
• 常驻：Gmail、日历等网站在每个 Space 都可用。
• 专注模式：按 Space 开启，无关网站会被拦截，可选「返回」「仅这次打开」「加入白名单」。
• 网址归位（可选）：打开已保存的网站，标签自动移到对应 Space。
• 支持 8 种语言。

注重隐私：无需账号，没有服务器，不做追踪，所有数据都在你的书签和本机里。

## Single purpose
Organize tabs into emoji-labeled Spaces (tab groups backed by bookmark folders), with optional per-Space focus mode.

## Permission justifications
- bookmarks: Each Space and its pinned sites are stored as a bookmark folder so they persist and sync across devices.
- tabs: Read tab URLs/titles to list them in the side panel, move tabs between Spaces, and apply focus mode.
- tabGroups: Each Space is shown as a Chrome tab group; switching Spaces collapses/expands groups.
- storage: Save settings (colors, focus mode, allowlists, auto-routing).
- sidePanel: The extension's UI lives in the side panel.
- Remote code: No. All code is bundled.

## Privacy practices
- Data collected: none. (Tick nothing in the data-usage list.)
- Certify: not sold to third parties; not used for unrelated purposes; not used for creditworthiness.
- Privacy policy URL: link to the README's Privacy section, e.g.
  https://github.com/xiaohehu/Spacemoji#privacy
