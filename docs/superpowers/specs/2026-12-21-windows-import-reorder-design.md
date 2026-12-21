# 0.1.3 design: windows, importing tab groups, reordering Spaces

Approved in conversation on 2026-12-21. The problems come from using Spacemoji on a work computer that already had tab groups.

## Problems
1. Existing Chrome tab groups can't become Spaces. The user had to create every Space and pin every page by hand.
2. Every new window inherits the last-used Space. Its first new tab creates another group with the same title, so the tab strip fills with groups that look like duplicate Spaces.
3. The emoji bar can't be reordered by dragging.

## Decisions

### Windows: one Space lives in one window at a time
- A window's current Space is stored per window. The global "last Space" fallback is removed; it was the cause of problem 2.
- A new window belongs to no Space. Its panel shows the emoji bar with nothing selected and the header "Pick a Space below".
- Activating a tab updates the window's current Space:
  - a tab in a Space's group → that Space
  - a pinned tab (a favorite) → unchanged
  - an ungrouped tab, or a tab in a group that isn't a Space → none
  - a tab created in the last moment (a new tab) → ignored; adopting it decides
- A new tab joins the window's current Space if there is one, otherwise it stays as it is. So new tabs follow where you are.
- Choosing a Space (click, Alt+1–9, or a global shortcut):
  - its group is in this window → switch, as today
  - it's open in another window → focus that window and show the Space there
  - it isn't open anywhere → open it in this window
- Dropping a tab or pin on a Space that's open in another window moves the tab into that window's group.
- Auto-routing doesn't move a tab when the target Space is open in another window.
- Deleting the current Space leaves the window with no Space instead of switching to the first one.
- Duplicate groups left over from before aren't merged. The group in the current window wins.
- After a restart, window ids change, so the panel falls back to the Space of the window's active tab.

### Importing tab groups (settings page)
- The section "Import tab groups" sits at the top of the settings page, shown only when importable groups exist. Settings opens by itself on first install, which serves as the first-install prompt.
- The side panel's emoji bar shows an import button when importable groups exist. It opens settings at that section.
- An importable group is a group in any window whose title isn't a Space title.
- Each row has a checkbox (ticked), the group's color, an editable title, and the tab count.
  - The default title is an emoji matching the group's color, then the group's name, or the first tab's site if the group has no name.
  - The user can change the emoji by editing the text. There is no emoji picker on the settings page.
- "Save each group's tabs as pins" is ticked by default.
- Titles must be unique among existing Spaces and the ticked rows. Duplicates are flagged and block the import.
- On import, for each ticked group, in list order:
  - create the Space folder
  - store the group's color as the Space's color
  - rename the group to the Space title
  - if pins are on: add the group's http(s) tabs as pins in tab order, skipping duplicate URLs, and bind each pin to its open tab
  - if the window's active tab is in the group, make it that window's current Space
- Groups stay in their windows.

### Reordering the emoji bar
- Emoji buttons are draggable onto the bar. Dropping one moves its bookmark folder among the Space folders, after the favorites.

## Not in this version
- "Move this Space to this window".
- Syncing a group renamed in Chrome's own menu back to its Space.
- An emoji picker on the settings page.

## Builder's calls
- The import UI lives on the settings page, not in the side panel. The panel is too narrow, and the first-install prompt and the regular entry share one UI.
- Emoji per color: grey ⚪, blue 🔵, red 🔴, yellow 🟡, green 🟢, pink 🩷, purple 🟣, cyan 🩵, orange 🟠.
