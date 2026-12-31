# Day 3 keyboard accessibility

The fitting room and Partner Console can be opened and operated with the keyboard. The browser audit exercises desktop and a 360 px viewport.

```text
Tab → skip link or named control → keyboard action
Open dialog → initial focus → Tab and Shift+Tab cycle → Escape returns focus
Partner tab → Left, Right, Home, or End → selected tab and its labelled panel
```

- The first Tab reveals **Skip to main content**. Both layouts expose **Primary navigation**, **3D fitting preview**, and **Camera and fit controls**.
- The Partner Console groups its two views into labelled tabs and panels. Its switches announce a short name and separate help text. Enter submits the tracking form while Escape closes it and discards unsaved changes.
- Clearing the demo click log focuses its commission checkbox. Deleting a saved look focuses **Save Look**. These controls remain available after the corresponding delete buttons disappear.
- Both mobile drawers and the Partner Console reuse the native dialog. Chrome checks forward and reverse wrapping, Escape dismissal, and focus restoration to the opener. The mobile check also verifies keyboard adjustment of the height slider.

The tab and dialog behavior follows the W3C authoring patterns. [Tabs](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) · [Modal dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

## Reproduce the checks

Use Node.js 24 and Google Chrome. The browser audit starts a loopback Vite server and uses fresh browser sessions with demo data.

```sh
npm ci
node scripts/browser-audit/keyboard-studio.mjs
npm run lint
npm test
npm run build
```

The `front-end` GitHub workflow runs the keyboard audit. Screen-reader announcements and non-Chrome browsers require separate verification.
