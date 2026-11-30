/*
  Scroll-driven horizontal swipe (shared by "The science behind Avure" and "Clinical ingredients").

  Markup:
    <div data-scroll-swipe data-scroll-swipe-image=".selector-of-card-image" data-scroll-swipe-ratio="1.25">
      <div data-scroll-swipe-sticky>            pinned area (CSS: sticky, top 0, height 100svh)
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

  Card size: --swipe-card (px) = the smaller of the CSS value --swipe-card-max (set per section and
  breakpoint) and the room left in the pinned area for the card image (image height = width x ratio),
  so on a short screen the cards shrink, never the text.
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

    const reset = () => {
      outer.classList.remove('is-scroll-driven');
      outer.style.height = '';
      outer.style.removeProperty('--swipe-card');
      track.style.transform = '';
      distance = 0;
      scrollLength = 0;
    };

    const measure = () => {
      if (reduce.matches || track.children.length < 2) return reset();
      outer.classList.add('is-scroll-driven');

      /* card size */
      const first = track.firstElementChild;
      const image = imageSelector ? first.querySelector(imageSelector) : null;
      const max = resolveLength(outer, '--swipe-card-max') || window.innerWidth * 0.6;
      let card = max;
      if (image) {
        const stickyStyle = getComputedStyle(sticky);
        const stickyBox = sticky.getBoundingClientRect();
        const viewportTop = viewport.getBoundingClientRect().top - stickyBox.top;
        const extra = first.getBoundingClientRect().height - image.getBoundingClientRect().height;
        const room = sticky.clientHeight - px(stickyStyle.paddingBottom) - viewportTop - extra;
        card = Math.min(max, room / ratio);
      }
      outer.style.setProperty('--swipe-card', `${Math.max(120, Math.floor(card))}px`);

      /* travel and outer height */
      distance = Math.max(0, track.scrollWidth - viewport.clientWidth);
      if (distance < 1) return reset();
      scrollLength = Math.max(distance, track.children.length * perCard * window.innerHeight);
      outer.style.height = `${sticky.offsetHeight + scrollLength}px`;
      update(true);
    };

    /* progress from the page scroll; cards follow 1:1 with light smoothing */
    const update = (instant) => {
      if (!distance) return;
      const top = outer.getBoundingClientRect().top;
      const progress = Math.min(1, Math.max(0, -top / scrollLength));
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
    const onScroll = () => update(false);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', remeasure);
    window.addEventListener('load', remeasure);
    reduce.addEventListener?.('change', remeasure);
    const ro = 'ResizeObserver' in window ? new ResizeObserver(remeasure) : null;
    ro?.observe(viewport);
    track.querySelectorAll('img').forEach((img) => {
      if (!img.complete) img.addEventListener('load', remeasure, { once: true });
    });
    measure();

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', remeasure);
      window.removeEventListener('load', remeasure);
      reduce.removeEventListener?.('change', remeasure);
      ro?.disconnect();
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
