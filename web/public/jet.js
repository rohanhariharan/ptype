// As the page scrolls, the MacBook holds still and draws back, and the line
// comes in to it from both sides.
const story = document.querySelector(".story");
if (story) {
  const stage = story.querySelector(".stage"), mac = stage.querySelector(".shot.mac");
  const [left, right] = stage.querySelectorAll(".line");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const beside = matchMedia("(min-width: 900px)");
  const ease = (t) => t * t * (3 - 2 * t);

  function draw() {
    // It pins in the middle of the screen; by the time it has been there a
    // while, everything has arrived.
    const pin = Math.max(12, (innerHeight - stage.offsetHeight) / 2);
    stage.style.top = `${pin}px`;
    const start = story.getBoundingClientRect().top + scrollY - pin;
    const t = still.matches ? 1 : ease(Math.max(0, Math.min(1, scrollY / (Math.max(0, start) + 320))));
    // Beside the words on a wide screen; between them on a narrow one.
    const end = beside.matches ? Math.min(0.64, (stage.clientWidth - 580) / stage.clientWidth) : 1;
    mac.style.transform = `scale(${1 - (1 - end) * t})`;
    const come = Math.max(0, (t - 0.25) / 0.75);
    for (const [line, side] of [[left, -1], [right, 1]]) {
      line.style.opacity = come;
      line.style.transform = `translateX(${side * (1 - come) * 45}vw)`;
    }
  }
  addEventListener("scroll", draw, { passive: true });
  addEventListener("resize", draw);
  addEventListener("load", draw);
  still.addEventListener("change", draw);
  draw();
}

// The recording plays by itself, unless motion is unwelcome; a press pauses it.
const screen = document.querySelector("video.screen");
if (screen) {
  const toggle = () => (screen.paused ? screen.play() : screen.pause());
  screen.addEventListener("click", toggle);
  screen.addEventListener("keydown", (event) => {
    if (event.key === " " || event.key === "Enter") { event.preventDefault(); toggle(); }
  });
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) screen.play().catch(() => {});
}
