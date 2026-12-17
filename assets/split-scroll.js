/*
  Split-scroll: two columns where the short one stays pinned while the long one scrolls, then both
  scroll on together (layout in assets/avure-desktop.css, .split-scroll).

  Markup:
    <div class="split-scroll" data-split-scroll>
      <div class="split-scroll__long">...</div>    long column (one or more blocks, in order)
      <div class="split-scroll__short">...</div>   short column, pinned
      <div class="split-scroll__long">...</div>

  The short column pins below the header when it fits on the screen; a taller panel pins by its
  bottom edge (scrolls until its end is visible, then stays) - see check() below.
*/
(() => {
  if (window.AvureSplitScroll) return;
  const boxes = new Set();

  const check = (box) => {
    const short = box.querySelector(':scope > .split-scroll__short');
    if (!short) return;
    /* sticky top = header height (set by sections/header.liquid) + 24px, as in the CSS. A panel taller
       than the screen pins by its bottom edge instead: top goes negative so the panel scrolls until its
       last line is 24px above the bottom of the screen, then stays there while the long column scrolls
       on. Writing the top doesn't change the panel's size, so the ResizeObserver below can't loop. */
    const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) || 0;
    const fitTop = header + 24;
    const top = Math.round(Math.min(fitTop, window.innerHeight - short.offsetHeight - 24));
    const value = `${top}px`;
    if (short.style.getPropertyValue('--split-top') !== value) short.style.setProperty('--split-top', value);
    if (!box.classList.contains('is-pinnable')) box.classList.add('is-pinnable');
  };
  const checkAll = () => boxes.forEach(check);

  const init = (root = document) => {
    root.querySelectorAll('[data-split-scroll]').forEach((box) => {
      if (boxes.has(box)) return;
      boxes.add(box);
      if ('ResizeObserver' in window) {
        const short = box.querySelector(':scope > .split-scroll__short');
        if (short) new ResizeObserver(() => check(box)).observe(short);
      }
      check(box);
    });
  };

  window.AvureSplitScroll = { init, checkAll };
  window.addEventListener('resize', checkAll);
  window.addEventListener('load', checkAll);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init());
  else init();
  document.addEventListener('shopify:section:load', (e) => init(e.target));
})();
