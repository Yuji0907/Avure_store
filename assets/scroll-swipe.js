/*
  Scroll-driven horizontal swipe (shared by "The science behind Avure" and "Clinical ingredients").

  Markup:
    <div data-scroll-swipe data-scroll-swipe-image=".selector-of-card-image" data-scroll-swipe-ratio="1.25">
      <div data-scroll-swipe-sticky>            pinned area (CSS: sticky; see "Pinned box" below)
        ...                                     header / intro, any layout
        <div data-scroll-swipe-viewport>        visible width of the cards
          <div data-scroll-swipe-track>         one row of cards, moved with transform
            <card> <card> ...

  While the outer box passes the top of the screen, page scroll moves the track from the first card to
  the last (progress = how far the outer box has scrolled past the top / travel), then it unpins.
  The script adds .is-scroll-driven to the outer box; without it (no JS, reduced motion, everything
  already fits) the section keeps its normal swipeable slider.

  Scroll length: the pinned scroll is longer than the sideways travel, so it never feels like a jolt:
  scrollLength = max(distance, cards x data-scroll-swipe-length x viewport height) (default 0.6 per card),
  progress = scrolled / scrollLength, x = progress x distance. The cards follow the scroll 1:1 with a
  light smoothing (half the remaining gap per frame), no pull toward a card.

  Pinned box: the section CSS sets its height (100svh on desktop, auto = as tall as its content on
  phones/tablet) and top: max(var(--pin-top-min), calc((100svh - var(--pin-h)) / 2)), so a box shorter
  than the screen pins in the middle of it, never higher than --pin-top-min (the header height on
  phones, 0 on desktop). The script writes --pin-h = the box's measured height and counts the progress
  from the moment the box reaches that top.

  Card size: --swipe-card (px) = the smaller of the CSS value --swipe-card-max (set per section and
  breakpoint) and the room the screen leaves for the card image (100svh - --pin-top-min - the box's
  paddings - what sits above the cards; image height = width x ratio), so on a short screen the cards
  shrink, never the text. The room comes from the screen, not from the box, so the box's own height
  never feeds back into the card size.

  Stability: measured in one deterministic pass on real viewport changes only (width, 100svh,
  image/font load); --swipe-card, --pin-h and the outer height are written only when they change.
  Set window.AvureScrollSwipeDebug = true to log every --swipe-card write.
*/
(() => {
  if (window.AvureScrollSwipe) return;
  const instances = new Map();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  const px = (value) => parseFloat(value) || 0;

  /* resolve a length custom property (may be a calc()) to px */
  const resolveLength = (host, name) => {
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;visibility:hidden;height:0;width:var(${name}, 0px)`;
    host.appendChild(probe);
    const width = probe.getBoundingClientRect().width;
    probe.remove();
    return width;
  };

  /* 100svh in px (the small viewport: the iOS toolbar showing / hiding doesn't change it) */
  const screenHeight = (host) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;width:0;height:100vh;height:100svh';
    host.appendChild(probe);
    const height = probe.getBoundingClientRect().height;
    probe.remove();
    return height || window.innerHeight;
  };

  const create = (outer) => {
    const sticky = outer.querySelector('[data-scroll-swipe-sticky]');
    const viewport = outer.querySelector('[data-scroll-swipe-viewport]');
    const track = outer.querySelector('[data-scroll-swipe-track]');
    if (!sticky || !viewport || !track) return null;
    const imageSelector = outer.dataset.scrollSwipeImage || '';
    const ratio = px(outer.dataset.scrollSwipeRatio) || 1;
    const perCard = outer.dataset.scrollSwipeLength ? px(outer.dataset.scrollSwipeLength) : 0.6;

    let distance = 0;
    let scrollLength = 0;
    let x = 0;
    let target = 0;
    let frame = 0;
    let cardPx = 0;
    let heightPx = 0;
    let pinPx = 0;
    let pinTop = 0;
    let lastWidth = 0;
    let lastScreen = 0;

    const reset = () => {
      outer.classList.remove('is-scroll-driven');
      outer.style.height = '';
      outer.style.removeProperty('--swipe-card');
      outer.style.removeProperty('--pin-h');
      track.style.transform = '';
      distance = 0;
      scrollLength = 0;
      cardPx = 0;
      heightPx = 0;
      pinPx = 0;
      pinTop = 0;
    };

    /* write --swipe-card only for a real change (>= 2px) */
    const setCard = (value) => {
      const next = Math.max(120, Math.floor(value));
      if (cardPx && Math.abs(next - cardPx) < 2) return;
      cardPx = next;
      outer.style.setProperty('--swipe-card', `${next}px`);
      if (window.AvureScrollSwipeDebug) console.log('[scroll-swipe] --swipe-card', next, outer);
    };

    /* the text under the image (title, INCI, tags, description) at a given card width */
    const textHeight = (width) => {
      outer.style.setProperty('--swipe-card', `${Math.floor(width)}px`);
      const first = track.firstElementChild;
      const image = first.querySelector(imageSelector);
      return first.getBoundingClientRect().height - image.getBoundingClientRect().height;
    };

    /* One deterministic pass from fixed inputs (screen height, layout above the cards, max width).
       No observers on the cards, so a new card size can't trigger another measure. */
    const measure = () => {
      if (reduce.matches || track.children.length < 2) return reset();
      outer.classList.add('is-scroll-driven');
      lastWidth = window.innerWidth;
      const screen = screenHeight(outer);
      lastScreen = screen;
      const topMin = resolveLength(outer, '--pin-top-min');

      const max = resolveLength(outer, '--swipe-card-max') || window.innerWidth * 0.6;
      let card = max;
      if (imageSelector && track.firstElementChild.querySelector(imageSelector)) {
        /* room for the cards = screen - minimum pin offset - paddings - what sits above the cards.
           Measured from the top of the pinned content (not of the pinned box), so a centred layout
           can't hide an overflow. */
        const stickyStyle = getComputedStyle(sticky);
        const contentTop = (sticky.firstElementChild || viewport).getBoundingClientRect().top;
        const above = viewport.getBoundingClientRect().top - contentTop;
        const room = screen - topMin - px(stickyStyle.paddingTop) - px(stickyStyle.paddingBottom) - above;
        /* text height measured at the max width, then once more at the resulting width (narrower cards
           can wrap one more line); two fixed passes, then done */
        card = Math.min(max, (room - textHeight(max)) / ratio);
        if (card < max) card = Math.min(card, (room - textHeight(card)) / ratio);
        /* restore the current value before the guarded write */
        if (cardPx) outer.style.setProperty('--swipe-card', `${cardPx}px`);
      }
      setCard(card);

      /* travel, pinned scroll length (from 100svh, so the iOS toolbar can't move it), the pinned box's
         height (--pin-h, which only moves its sticky top) and the outer height, written only on change */
      distance = Math.max(0, track.scrollWidth - viewport.clientWidth);
      if (distance < 1) return reset();
      scrollLength = Math.max(distance, track.children.length * perCard * screen);
      const pin = Math.round(sticky.offsetHeight);
      if (pin !== pinPx) {
        pinPx = pin;
        outer.style.setProperty('--pin-h', `${pin}px`);
      }
      pinTop = px(getComputedStyle(sticky).top);
      const height = Math.round(pin + scrollLength);
      if (height !== heightPx) {
        heightPx = height;
        outer.style.height = `${height}px`;
      }
      update(true);
    };

    /* progress from the page scroll; cards follow 1:1 with light smoothing (transform only, no scrolling) */
    const update = (instant) => {
      if (!distance) return;
      /* the box pins when the outer top reaches the box's sticky top */
      const top = outer.getBoundingClientRect().top;
      const progress = Math.min(1, Math.max(0, (pinTop - top) / scrollLength));
      target = progress * distance;
      if (instant) x = target;
      cancelAnimationFrame(frame);
      const step = () => {
        x += (target - x) * 0.5;
        if (Math.abs(target - x) < 0.5) x = target;
        track.style.transform = `translate3d(${-x}px, 0, 0)`;
        if (x !== target) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };

    let pending = 0;
    const remeasure = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(measure);
    };
    /* only a real viewport change: a new width, or a new 100svh (so not the iOS toolbar) */
    const onResize = () => {
      if (window.innerWidth === lastWidth && Math.abs(screenHeight(outer) - lastScreen) < 1) return;
      remeasure();
    };
    const onScroll = () => update(false);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('load', remeasure);
    reduce.addEventListener?.('change', remeasure);
    document.fonts?.ready.then(remeasure);
    track.querySelectorAll('img').forEach((img) => {
      if (!img.complete) img.addEventListener('load', remeasure, { once: true });
    });
    measure();

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('load', remeasure);
      reduce.removeEventListener?.('change', remeasure);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(pending);
      reset();
    };
  };

  const init = (root = document) => {
    root.querySelectorAll('[data-scroll-swipe]').forEach((outer) => {
      if (instances.has(outer)) return;
      const destroy = create(outer);
      if (destroy) instances.set(outer, destroy);
    });
  };
  const destroyIn = (root) => {
    instances.forEach((destroy, outer) => {
      if (root.contains(outer)) {
        destroy();
        instances.delete(outer);
      }
    });
  };

  window.AvureScrollSwipe = { init, destroyIn };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init());
  else init();
  document.addEventListener('shopify:section:load', (e) => init(e.target));
  document.addEventListener('shopify:section:unload', (e) => destroyIn(e.target));
})();
