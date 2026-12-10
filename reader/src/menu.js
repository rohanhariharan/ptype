/**
 * A context menu for the selection. The actions are placeholders for now —
 * they log and close; nothing is wired to a model yet.
 */

const ITEMS = [
  {
    id: "diagram",
    label: "Create Diagram",
    icon: `<rect x="1.7" y="1.9" width="5" height="4" rx="1"/><rect x="1.7" y="10.1" width="5" height="4" rx="1"/><rect x="9.3" y="6" width="5" height="4" rx="1"/><path d="M6.7 3.9h1.4v4.1h1.2M6.7 12.1h1.4V8"/>`,
  },
  {
    id: "explain",
    label: "Explain",
    icon: `<path d="M8 2.1a4.2 4.2 0 0 0-2.5 7.6c.4.3.6.8.6 1.3h3.8c0-.5.2-1 .6-1.3A4.2 4.2 0 0 0 8 2.1Z"/><path d="M6.4 13.1h3.2M7 14.6h2"/>`,
  },
  {
    id: "summarise",
    label: "Summarise",
    icon: `<path d="M2.4 3.9h11.2M2.4 7h11.2M2.4 10.1h7.4M2.4 13.2h4.6"/>`,
  },
  {
    id: "rewrite",
    label: "Rewrite",
    icon: `<path d="M11.1 2.5 13.5 4.9 6 12.4l-3.4 1.1 1-3.5 7.5-7.5Z"/><path d="M9.7 3.9l2.4 2.4"/>`,
  },
  {
    id: "translate",
    label: "Translate",
    icon: `<circle cx="8" cy="8" r="5.9"/><path d="M2.3 8h11.4"/><path d="M8 2.1a9.4 9.4 0 0 1 0 11.8 9.4 9.4 0 0 1 0-11.8Z"/>`,
  },
];

export function mountContextMenu(view) {
  const menu = document.createElement("div");
  menu.className = "menu";
  menu.hidden = true;
  menu.setAttribute("role", "menu");

  for (const item of ITEMS) {
    const btn = document.createElement("button");
    btn.className = "menu-item";
    btn.type = "button";
    btn.setAttribute("role", "menuitem");
    btn.dataset.id = item.id;

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("width", "15");
    svg.setAttribute("height", "15");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.4");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.innerHTML = item.icon;

    const label = document.createElement("span");
    label.textContent = item.label;

    btn.append(svg, label);
    menu.appendChild(btn);
  }

  document.body.appendChild(menu);

  let open = false;

  const close = () => {
    if (!open) return;
    menu.hidden = true;
    open = false;
  };

  const show = (x, y) => {
    menu.hidden = false;
    open = true;

    const { width, height } = menu.getBoundingClientRect();
    const left = Math.min(x, window.innerWidth - width - 8);
    const top = Math.max(8, Math.min(y, window.innerHeight - height - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    menu.querySelector(".menu-item")?.focus({ preventScroll: true });
  };

  view.dom.addEventListener("contextmenu", (event) => {
    const selection = view.state.selection.main;
    if (selection.empty) return;
    event.preventDefault();
    show(event.clientX, event.clientY);
  });

  menu.addEventListener("click", (event) => {
    const item = event.target.closest(".menu-item");
    if (!item) return;
    // dangling: nothing is wired yet
    console.info("[menu]", item.dataset.id);
    close();
    view.focus();
  });

  menu.addEventListener("keydown", (event) => {
    const items = [...menu.querySelectorAll(".menu-item")];
    const index = items.indexOf(document.activeElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(index + 1) % items.length].focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length].focus();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      items[index]?.click();
    }
  });

  document.addEventListener(
    "pointerdown",
    (event) => {
      if (!open) return;
      if (!menu.contains(event.target)) close();
    },
    true,
  );

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
      view.focus();
    }
  });

  view.scrollDOM.addEventListener("scroll", close, { passive: true });
  window.addEventListener("blur", close);
}
