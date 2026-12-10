/*
 * The bar above a chat. Left: out of the sidebar (the same switch that lives in
 * the sidebar head, so hiding it does not strand you). Middle: who you are
 * talking to — an avatar and a name, both fed by setChatHeader(). Right: voice,
 * which is a stub until there is something to connect to.
 */
(() => {
  const collapse = document.getElementById('chat-collapse');
  collapse?.addEventListener('click', () => document.getElementById('toggle-side')?.click());

  // a shadow under the bar once the transcript starts sliding under it
  const term = document.getElementById('term');
  const fade = document.querySelector('.chat-fade');
  if (term && fade) {
    const syncFade = () => {
      // active only when a message has crossed the top edge of the window
      const first = term.querySelector('.turn');
      const out = first ? first.getBoundingClientRect().top < 40 : term.scrollTop > 2;
      fade.classList.toggle('on', out);
    };
    term.addEventListener('scroll', syncFade, { passive: true });
    syncFade();
  }

  // Escape closes the in-app browser instead of leaving the window split
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const panel = document.getElementById('browser-panel');
    if (panel && !panel.hidden) {
      e.preventDefault();
      document.getElementById('bp-close')?.click();
    }
  });

  const voice = document.getElementById('chat-voice');
  voice?.addEventListener('click', () => {
    const on = voice.dataset.on === '1';
    voice.dataset.on = on ? '0' : '1';
    voice.setAttribute('aria-pressed', String(!on));
    const hint = document.querySelector('#view-chat .prompt-hint');
    if (hint) {
      hint.textContent = 'Voice chat is a placeholder — it is not wired to a model yet.';
      hint.hidden = false;
      clearTimeout(voice._hint);
      voice._hint = setTimeout(() => {
        hint.hidden = true;
      }, 2600);
    }
  });
})();
