/*
 * The sidebar's glass follows the pointer's row instead of every row painting
 * its own background: one pane that moves, stretches and settles with a spring,
 * which is what makes the iOS tab bar feel liquid rather than like a hover
 * state. It is pointer-events:none, so rows keep their own clicks.
 */
(() => {
  const side = document.querySelector('.side');
  if (!side) return;

  const pill = document.createElement('span');
  pill.className = 'glass-pill';
  pill.setAttribute('aria-hidden', 'true');
  side.appendChild(pill);

  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let current = null;

  function place(el) {
    if (!el) return;
    const s = side.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.width === 0) return;
    pill.style.width = r.width + 'px';
    pill.style.height = r.height + 'px';
    pill.style.transform = `translate3d(${r.left - s.left}px, ${r.top - s.top}px, 0)`;
    pill.style.opacity = '1';
  }

  function hide() {
    current = null;
    pill.style.opacity = '0';
  }

  const rowOf = (target) => (target instanceof Element ? target.closest('.row, .topic') : null);

  side.addEventListener('pointerover', (e) => {
    const row = rowOf(e.target);
    if (row && row !== current) {
      current = row;
      place(row);
    }
  });
  side.addEventListener('pointerleave', hide);
  side.addEventListener('focusin', (e) => {
    const row = rowOf(e.target);
    if (row) {
      current = row;
      place(row);
    }
  });
  side.addEventListener('focusout', hide);

  // A collapsed sidebar, a theme swap or a resize all move the rows under it.
  const resync = () => {
    if (current && document.contains(current) && current.matches(':hover')) place(current);
    else hide();
    if (!reduce) pill.style.transitionDuration = '';
  };
  window.addEventListener('resize', resync);
  new MutationObserver(resync).observe(side, { childList: true, subtree: true });
})();
