/*
  Split-scroll: two columns where the short one stays pinned while the long one scrolls, then both
  scroll on together (layout in assets/avure-desktop.css, .split-scroll).

  Markup:
    <div class="split-scroll" data-split-scroll>
      <div class="split-scroll__long">...</div>    long column (one or more blocks, in order)
      <div class="split-scroll__short">...</div>   short column, pinned
      <div class="split-scroll__long">...</div>

  The short column only pins (.is-pinnable) when it fits on the screen below its sticky top;
  a taller panel just scrolls with the page.
*/
(() => {
  if (window.AvureSplitScroll) return;
  const boxes = new Set();

  const check = (box) => {
    const short = box.querySelector(':scope > .split-scroll__short');
    if (!short) return;
    /* sticky top = header height (set by sections/header.liquid) + 24px, as in the CSS */
    const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) || 0;
    const top = header + 24;
    /* write only on a change, with 8px of hysteresis so a panel right at the limit can't flip
       between pinned and not pinned (toggling the class doesn't change the panel's size, so the
       ResizeObserver below can't loop) */
    const pinned = box.classList.contains('is-pinnable');
    const fits = short.offsetHeight + top <= window.innerHeight + (pinned ? 8 : -8);
    if (fits !== pinned) box.classList.toggle('is-pinnable', fits);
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
