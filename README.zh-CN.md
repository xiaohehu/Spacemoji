<p align="center"><img src="docs/images/logo.png" width="128" alt="Spacemoji logo"></p>

# Spacemoji

[English](README.md) | **简体中文**

> 一个 emoji，一个 Space。给 Chrome 用的 Arc 风格工作区，自带专注模式。

Spacemoji 把 Arc / Dia 的 **Space** 带到 Chrome。在侧边栏点一下 emoji，整个浏览器就切换到另一个场景：「学习」的标签收起来，「工作」的标签原样回来。

![Spacemoji：Coding Space，顶部是常驻，下面是固定网页和打开的标签](docs/images/coding.png)

| 一键切换 Space | 每个 Space 可设颜色和专注模式 |
|---|---|
| ![Shopping Space](docs/images/shopping.png) | ![Space 菜单和专注模式](docs/images/space-menu.png) |

| 专注模式：拦截与当前 Space 无关的网站 |
|---|
| ![专注模式拦截页](docs/images/focus.png) |

## 功能

- **Emoji Space**：侧边栏底部是一排 emoji，点一下（或按快捷键）就切换 Space，其他 Space 的标签组会自动折叠。
- **基于书签，同步到手机**：每个 Space = 一个 Chrome 标签组 + 一个书签文件夹（`书签栏 › Spaces › 🎮 名字`）。固定的网页就是普通书签，通过 Chrome 同步到手机；在任何设备上加的书签，都会出现在对应的 Space 里。
- **固定网页 + 子文件夹**：把标签固定到 Space，用多层文件夹整理，拖拽排序，也能拖到别的 Space。
- **常驻**：类似 Arc 的 Favorites，在每个 Space 都可用（比如 Gmail、日历），以 Chrome 固定标签页打开。
- **专注模式（按 Space 开启）**：只允许打开当前 Space 里的网站。打开其他网站会显示拦截页，可选「返回」「仅这次打开」「加入白名单」。
- **网址归位（可选，默认关闭）**：打开保存在其他 Space 的网站时，自动把标签移过去。
- **不再弹「删除标签组」**：关掉 Space 里最后一个标签时，会留在当前 Space 并打开一个空白标签。
- **8 种语言**：English、简体中文、繁體中文、日本語、한국어、Français、Deutsch、Español，emoji 搜索也支持对应语言。

## 安装

还没上架 Chrome 商店，暂时从源码加载：

1. clone 这个仓库。
2. 打开 `chrome://extensions`，开启右上角的 **开发者模式**。
3. 点 **加载已解压的扩展程序**，选择仓库目录。
4. 按 <kbd>Alt</kbd>+<kbd>S</kbd>（或点工具栏图标）打开侧边栏。

需要支持 Side Panel API 的 Chrome（116 及以上）。

## 使用

| 操作 | 方法 |
|---|---|
| 切换 Space | 点 emoji，或用快捷键 |
| 新建 Space | 点 emoji 栏上的 ＋ |
| 重命名 Space | 双击顶部的 Space 名称 |
| 颜色 / 专注模式 / 删除 | 右键 emoji |
| 固定标签 | 点 **＋ 固定当前标签**，或把标签拖到「固定」区 |
| 新建文件夹 | 点「固定」旁边的 ＋📂 |
| 添加常驻 | 把标签或固定网页拖到顶部的常驻栏 |
| 移到其他 Space | 把固定网页、文件夹或标签拖到目标 Space 的 emoji 上 |
| 设置 | 右键 emoji › *设置* |

**快捷键**：<kbd>Alt</kbd>+<kbd>S</kbd> 打开或关闭侧边栏。焦点在侧边栏时，<kbd>Alt</kbd>+<kbd>1</kbd>…<kbd>9</kbd> 切换 Space；想在任何地方都能切换，到 `chrome://extensions/shortcuts` 设置全局快捷键。

## 原理

```
书签栏
└── Spaces
    ├── Gmail              ← 常驻（直接放在 Spaces 下的网址）
    ├── 📚 学习            ← 一个 Space（文件夹）
    │   ├── LeetCode       ← 固定网页
    │   └── 📂 视频        ← 子文件夹
    └── 🎮 娱乐
```

书签是唯一的数据源，所以重启不会丢，还能跨设备同步。标签组只是每个 Space 在当前窗口里的实时状态。

## 隐私

Spacemoji 不发任何网络请求，不收集任何数据。所有内容都存在你的书签和本机的 `chrome.storage` 里。

权限用途：`bookmarks`（Space 和固定网页）、`tabs` 和 `tabGroups`（切换 Space）、`storage`（设置）、`sidePanel`（界面）。

## 已知限制

- 扩展没法隐藏 Chrome 顶部的标签栏，所以标签组在上方仍然可见。
- 某些情况下 Chrome 仍会弹出自己的「删除标签组？」对话框，勾选一次「不再询问」即可。

## 开发

纯 ES modules，不需要构建。

```bash
npm test   # node --test，Chrome API 用 test/fakes.js 模拟
```

重新生成多语言 emoji 搜索数据：

```bash
node tools/build-emoji-data.mjs <emoji-picker-element-data 路径> src/vendor/emoji-data
```

## 致谢

- [emoji-picker-element](https://github.com/nolanlawson/emoji-picker-element)（Apache-2.0）
- Emoji 数据来自 [emoji-picker-element-data](https://github.com/nolanlawson/emoji-picker-element-data) / [emojibase](https://github.com/milesj/emojibase)（Apache-2.0 / MIT）

## 许可证

[MIT](LICENSE) © 2026 Xiaohe
