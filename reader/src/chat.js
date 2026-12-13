import { Marked } from "marked";

const SYSTEM = [
  "You are foreword, a reading assistant that runs entirely on this Mac.",
  "This build has no tools: you cannot open the user's files, mail, messages, calendar or the web.",
  "If you are asked to look something up, say plainly that you cannot see it yet.",
  "Never claim to see the user's screen, open apps, files or accounts: your only input is this conversation.",
  "Answer in direct prose. Keep it short unless detail is asked for.",
].join(" ");

const md = new Marked({ gfm: true, breaks: true });
md.use({ renderer: { html: () => "" } });

export function createChat({ api, getModel }) {
  const scroll = document.getElementById("chatScroll");
  const thread = document.getElementById("chatThread");
  const form = document.getElementById("chatForm");
  const input = document.getElementById("chatInput");
  const sendBtn = document.getElementById("chatSend");
  const modelEl = document.getElementById("chatModel");

  const messages = [];
  let stream = null; // { id, buffer, node }
  let streaming = false;
  let frame = 0;

  function setModel() {
    const model = getModel();
    modelEl.textContent = model
      ? `${model} · answers from this conversation only`
      : "Ollama isn't answering";
  }

  function autoGrow() {
    input.style.height = "auto";
    input.style.height = `${Math.min(180, input.scrollHeight)}px`;
  }

  function nearBottom() {
    return scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 90;
  }

  function scrollDown() {
    scroll.scrollTop = scroll.scrollHeight;
  }

  function bubble(role, text) {
    const wrap = document.createElement("div");
    wrap.className = `msg ${role}`;
    const body = document.createElement("div");
    body.className = "msg-body";
    if (role === "user") body.textContent = text;
    else body.innerHTML = md.parse(text || "");
    wrap.appendChild(body);
    thread.appendChild(wrap);
    scrollDown();
    return { wrap, body };
  }

  function setBusy(busy) {
    streaming = busy;
    form.classList.toggle("busy", busy);
    sendBtn.setAttribute("aria-label", busy ? "Stop" : "Send");
  }

  function paintStream() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!stream) return;
      const stick = nearBottom();
      stream.node.body.innerHTML = md.parse(stream.buffer);
      if (stick) scrollDown();
    });
  }

  api.onDelta(({ id, delta }) => {
    if (!stream || stream.id !== id) return;
    stream.buffer += delta;
    paintStream();
  });

  function note(text) {
    const p = document.createElement("p");
    p.className = "chat-note";
    p.textContent = text;
    thread.appendChild(p);
    scrollDown();
  }

  async function send(text) {
    const prompt = text.trim();
    if (!prompt || streaming) return;

    input.value = "";
    autoGrow();
    messages.push({ role: "user", content: prompt });
    bubble("user", prompt);

    const node = bubble("assistant", "");
    node.body.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';

    const id = crypto.randomUUID();
    stream = { id, buffer: "", node };
    setBusy(true);

    const result = await api.chat({
      id,
      model: getModel(),
      messages: [{ role: "system", content: SYSTEM }, ...messages],
    });

    const mine = stream;
    stream = null;
    setBusy(false);
    if (!mine) return;

    mine.node.body.innerHTML = md.parse(mine.buffer);
    const answer = mine.buffer.trim();

    if (result?.ok || result?.aborted) {
      if (answer) messages.push({ role: "assistant", content: answer });
      else mine.node.remove();
      if (result?.aborted && !answer) note("Stopped.");
      return;
    }

    mine.node.remove();
    note(`The model didn't answer — ${result?.error || "unknown error"}. Is Ollama running?`);
  }

  function stop() {
    if (!stream) return;
    api.cancelChat(stream.id);
  }

  function clear() {
    if (stream) stop();
    messages.length = 0;
    thread.innerHTML = "";
    input.value = "";
    autoGrow();
    input.focus();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!streaming) send(input.value);
  });

  sendBtn.addEventListener("click", () => {
    if (streaming) stop();
    else form.requestSubmit();
  });

  input.addEventListener("input", autoGrow);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  setModel();

  return {
    focus: () => input.focus(),
    clear,
    setModel,
    isStreaming: () => streaming,
  };
}
