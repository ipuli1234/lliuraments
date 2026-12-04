---
name: project-design
description: Visual and interaction design rules for the pages of this app, which must look like a finished product and not a prototype. Use when writing or changing HTML or CSS, and when reviewing page layout, styling or accessibility.
---

# Project design

The pages must look like a finished product, not a prototype. Follow every rule below. All code, comments and identifiers are in English; only the text the user reads on the page is in Catalan.

## Structure

- Semantic HTML: a `header` with the application name in an `h1`, a `main`, one `section` with its own `h2` per block, and a `footer`.
- The `html` element carries `lang="ca"`. The `head` contains a charset meta, a viewport meta and a descriptive `title`.

## Styles

- All styles live in `webs/styles.css`. No `style` attributes in the HTML and no styles applied from JavaScript.
- Colors, spacing and radii are defined once as CSS custom properties on `:root` and reused from there.
- One single font family: the system font stack, with a base size of 16px or more.
- Content is centered with a maximum width of 1280px. Every block is a card: white background, soft border and rounded corners, sitting on a light-gray page background.

## Tables

- The header row uses `th` cells with `scope="col"`. The name of each row is a `th` with `scope="row"`.
- Rows are separated by a thin line and cells have enough padding to breathe.
- Every data cell carries a `data-label` attribute with the title of its column; mobile styling uses it (see Mobile).

## States

- States are shown as badges: the text plus a soft background color — green for *Lliurat*, amber for *Tard*, gray for *Pendent*.
- Color is never the only clue: the text is always there too.

## Density (from 700px wide up)

- The main table is the centrepiece of the page and must be compact.
- Each row is a single line of content and never taller than 56px. Inside a cell, the state and the date sit side by side, never stacked, and the date is small text.
- Actions (Edita, Esborra) are small text-only buttons with no background and no border. On a student row they sit next to the name, on the same line.
- A practice's header column is narrow: it has a `max-width` of 200px, its title may take two lines (`white-space: normal`), and below it, on one line of small text, come the date, the day count and the actions.
- The student-name column is no wider than 280px.
- With these limits, a table with three practices plus the summary columns fits with no horizontal scrolling in a 1280px window.
- The first column stays fixed (`position: sticky`) while the table scrolls horizontally.

## Page order

- The table comes first; the forms for adding new entries come last, at the bottom of the page.

## Controls

- Everything clickable is a `button` element with visible text, and every form field has its own `label`.
- Delete buttons are visually distinct from the other buttons.
- Every action gives visible feedback: the table updates, and when something fails a message appears.

## Accessibility

- AA text contrast, visible focus on every interactive element, and nothing that depends on the mouse alone.

## Mobile (below 700px wide)

Inside a `@media (max-width: 699px)` query, and without changing the HTML:

- The main table stops being a grid and becomes one card per student, done in CSS only.
- The `table`, `tbody`, rows and cells become `display: block`.
- Each `tbody` row is a card: border, radius and margin.
- The name cell takes the full width at the top of the card, with the full name readable (never truncated or hidden) and its actions below it or beside it; the name cell is not sticky here.
- Each data cell is one line of the card: on the left, the column title, produced with `data-label` and `::before { content: attr(data-label) }`; on the right, the cell content.
- The label takes at least half the line's width and never breaks mid-word (no `word-break: break-all`).
- The table header stays visible: each practice `th` is a block with the title, the date and the actions stacked vertically, before the cards. The other header `th` cells — the corner one and the summary columns — are hidden; on mobile only the practice headers show.
- The footer row shows as one more card.
- The page never scrolls horizontally at any width from 360px up: no element is wider than the screen.

## Responsive

- The page must look right from 360px wide up to the desktop.

## Messages

- The page shows a clear message in Catalan while data is loading, when data cannot be loaded or saved, and when a list is empty.
