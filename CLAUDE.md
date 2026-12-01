# Avure store theme

## Before every commit (layout changes)
- Run `shopify theme dev` and check every changed page at 1280×720, 1440×900, 1888×826, 1920×1080
  and 375×812 (DevTools device toolbar or a Playwright script).
- In the console, run this and make sure it returns [] (no clipped content) and that
  scrollWidth === innerWidth (no horizontal scroll):
  ```js
  [...document.querySelectorAll('#MainContent *')].filter(e=>{const c=getComputedStyle(e);
  return /(hidden|clip)/.test(c.overflow+c.overflowY)&&e.scrollHeight>e.clientHeight+4&&e.clientHeight>50})
  .map(e=>e.className)
  ```
- Every button/CTA in the changed sections is fully visible and clickable at each size.
- Never let an <img> decide a section's height in a fixed-height or 100svh layout: use
  position:absolute + object-fit:cover inside a sized box.
- When you change a <button> into an <a> (or the reverse), check that the text is centered inside it
  at 375, 768, 1024 and 1440: the space above and below the text must be equal (±3px).
- Write in the commit message which sizes were checked.
- Automated version of these checks (headless Chrome over the DevTools protocol, no extra packages;
  run it while `shopify theme dev` is serving on 127.0.0.1:9292):
  `MSYS_NO_PATHCONV=1 node tools/layout-check.mjs <outDir> "/pages/colab=.pharma-colab__cta" "/=.colab-btn"`
  Each argument is `<path>=<CTA selector>[,<selector>]`. It runs the snippet above, compares scrollWidth
  with innerWidth (scrollbars hidden so they match), checks that each CTA is on screen, clickable and not
  clipped, saves a screenshot per size and exits 1 on any failure. In Git Bash, keep MSYS_NO_PATHCONV=1
  or the `/pages/...` paths get rewritten to Windows paths.
- Every card in a grid/slider has the same width as its grid column (±1px) and the first card starts at the
  grid's left edge. Check every tab of tabbed sections (Five skincare steps: Cleanse, Exfoliate, Hydrate,
  Protect, Treat), every listing page and every product slider, at 375, 768, 1024, 1440, 1888.
  Pages: / (best sellers, five skincare steps with each tab clicked, routines slider), /collections/all,
  /pages/concerns/dry-skin, /pages/routines-duos, a product page (best sellers).
  Automated: `node tools/card-width-check.mjs 1440 900` (one run per size). Per card list it checks card
  width = column width, first card at the grid's left edge, image box = card width, that the grid keeps its
  width when the cards are emptied (its width comes from the parent, not the cards), and that every tab
  shows the same card width. Exits 1 on any failure, also when a page shows no cards (e.g. a 401/502 from
  the dev server).
- When adding container-type, check that the element still gets its width from its parent
  (`container-type: inline-size` stops an element's content from giving it a width: a card whose image box
  is a container shrinks to its text unless the card and the box have width: 100%).

## Figma is the source of truth
- Figma file: https://www.figma.com/design/Efts9oVXvsZPLKJutt6b7T/Avure---Dzignex
- Before changing any section, open the matching frame with the Figma MCP (desktop frames for ≥1024px,
  "Website - Mobile Version" for phones) and read the real values: sizes, spacing, fonts, weights,
  colors, letter-spacing, line-height, radius, borders. Never estimate from screenshots.
- After the change, compare the page on localhost with the frame at 1440 and 375: list each value
  (Figma vs measured) in the commit message. Anything off by more than 2px or 0.1vw gets fixed before
  committing.
- Then run the existing checks (clipping, horizontal scroll, button text centered) on every page you
  touched, at 375, 768, 1024, 1440 and 1888.
