// The chat window. Add it to any website with one line:
//   <script src="https://your-chat-address/widget.js" defer></script>
(() => {
  const server = new URL(document.currentScript.src).origin;
  if (document.getElementById("docs-chatbot")) return;

  // Text is always added as text, never as HTML: nothing that a visitor, a
  // document or the AI writes can become part of the page.
  function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function icon(path) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.appendChild(document.createElementNS(svg.namespaceURI, "path")).setAttribute("d", path);
    return svg;
  }
  const ICONS = {
    chat: "M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 5v-5H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
    close: "M6 4.6 4.6 6l6 6-6 6L6 19.4l6-6 6 6 1.4-1.4-6-6 6-6L18 4.6l-6 6z",
    send: "M3 20.5v-7l9-1.5-9-1.5v-7L22 12z",
    page: "M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm7 2v4h4zM7 12v1.6h9V12zm0 4v1.6h9V16z",
  };

  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; margin: 0; font-family: "Fira Sans", system-ui, -apple-system, "Segoe UI", sans-serif; }
    button { font: inherit; cursor: pointer; border: 0; }
    button:focus-visible, input:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    svg { width: 24px; height: 24px; fill: currentColor; display: block; }
    .open { position: fixed; right: 20px; bottom: 20px; z-index: 2147483000; width: 62px; height: 62px; border-radius: 50%;
      display: grid; place-items: center; background: var(--accent); color: var(--on-accent); box-shadow: 0 6px 22px #0005; }
    .open svg { width: 30px; height: 30px; }
    .panel { position: fixed; right: 20px; bottom: 20px; z-index: 2147483000; width: min(390px, calc(100vw - 40px));
      height: min(640px, calc(100dvh - 40px)); display: flex; flex-direction: column; overflow: hidden; background: #fff;
      color: #26211f; border-radius: 18px; box-shadow: 0 12px 48px #0004; font-size: 16px; line-height: 1.45; }
    [hidden] { display: none !important; }
    header { display: flex; align-items: center; justify-content: space-between; padding: 14px 10px 14px 18px;
      background: var(--accent); color: var(--on-accent); font-size: 18px; font-weight: 600; }
    header button { background: none; color: inherit; padding: 6px; border-radius: 8px; }
    .demo { background: #26211f; color: #fff; font-size: 13.5px; padding: 7px 18px; }
    .log { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; background: #faf7f4; }
    .msg { max-width: 88%; padding: 10px 14px; border-radius: 16px; overflow-wrap: anywhere; white-space: pre-line; }
    .bot { align-self: flex-start; background: #fff; border: 1px solid #e8e0d9; border-bottom-left-radius: 5px; }
    .mine { align-self: flex-end; background: var(--accent); color: var(--on-accent); border-bottom-right-radius: 5px; }
    .unknown { border-left: 4px solid var(--accent); border-radius: 5px 16px 16px 5px; }
    .source { display: flex; gap: 9px; margin-top: 10px; padding-top: 10px; border-top: 1px solid #e8e0d9; font-size: 14px; line-height: 1.4; white-space: normal; }
    .source svg { flex: none; width: 20px; height: 20px; color: var(--accent); }
    .source b { display: block; font-weight: 600; }
    .source q { display: block; margin-top: 3px; font-style: italic; color: #5c524c; }
    .contact { margin-top: 8px; }
    .contact a { display: block; width: fit-content; color: inherit; font-weight: 600; margin-top: 3px; }
    .ideas { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
    .ideas button { padding: 8px 14px; border-radius: 16px; background: #fff; color: #26211f; border: 1.5px solid var(--accent); text-align: left; }
    form { display: flex; gap: 8px; padding: 12px; border-top: 1px solid #e8e0d9; }
    input { flex: 1; min-width: 0; font: inherit; font-size: 16px; padding: 10px 14px; border: 1px solid #a99c92; border-radius: 12px; background: #fff; color: inherit; }
    form input:focus-visible { outline-offset: -1px; }
    form button { width: 46px; border-radius: 12px; background: var(--accent); color: var(--on-accent); display: grid; place-items: center; }
    form button:disabled { opacity: .5; cursor: default; }
    .notice { padding: 0 14px 10px; font-size: 12px; line-height: 1.35; color: #6b605a; text-align: center; }
    @media (max-width: 480px) { .panel { inset: 0; width: 100%; height: 100dvh; border-radius: 0; } }
  `;

  function textColorOn(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return 1.05 / (light + 0.05) >= 4.5 ? "#ffffff" : "#1c1715";
  }

  // The conversation stays while the visitor moves between pages, in this tab only.
  const memory = {
    load() { try { return JSON.parse(sessionStorage.getItem("docs-chatbot")) || []; } catch { return []; } },
    save(list) { try { sessionStorage.setItem("docs-chatbot", JSON.stringify(list.slice(-20))); } catch {} },
  };

  function start(settings) {
    const t = settings.texts;
    const host = el("div");
    host.id = "docs-chatbot";
    host.lang = settings.language;
    host.style.setProperty("--accent", settings.color);
    host.style.setProperty("--on-accent", textColorOn(settings.color));
    const root = host.attachShadow({ mode: "open" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE);
    root.adoptedStyleSheets = [sheet];

    const open = root.appendChild(el("button", "open"));
    open.ariaLabel = t.open;
    open.append(icon(ICONS.chat));

    const panel = root.appendChild(el("section", "panel"));
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.ariaLabel = settings.name;
    const header = panel.appendChild(el("header"));
    header.append(el("span", "", settings.name));
    const close = header.appendChild(el("button"));
    close.ariaLabel = t.close;
    close.append(icon(ICONS.close));
    if (settings.demo) panel.append(el("div", "demo", t.demo));
    const log = panel.appendChild(el("div", "log"));
    log.setAttribute("role", "log");
    log.setAttribute("aria-live", "polite");
    const form = panel.appendChild(el("form"));
    const input = form.appendChild(el("input"));
    input.placeholder = input.ariaLabel = t.placeholder;
    input.maxLength = settings.question_length;
    input.autocomplete = "off";
    const send = form.appendChild(el("button"));
    send.ariaLabel = t.send;
    send.append(icon(ICONS.send));
    panel.append(el("div", "notice", t.notice));

    function show(message) {
      const box = el("div", message.kind === "mine" ? "msg mine" : "msg bot", message.text);
      if (message.kind === "unknown") box.classList.add("unknown");
      for (const s of message.sources || []) {
        const source = box.appendChild(el("div", "source"));
        source.append(icon(ICONS.page));
        const words = source.appendChild(el("div"));
        words.append(`${t.source}: `, el("b", "", s.document + (s.page ? ` · ${t.page} ${s.page}` : "")));
        if (s.section) words.append(s.section);
        if (s.quote) words.append(el("q", "", s.quote));
      }
      if (["unknown", "busy", "unavailable"].includes(message.kind)) {
        const contact = box.appendChild(el("div", "contact"));
        if (message.kind === "unknown") contact.append(t.contact);
        for (const way of settings.contact) contact.appendChild(el("a", "", way.text)).href = way.link;
      }
      log.append(box);
      // A long answer is read from its start.
      log.scrollTop = box.offsetHeight > log.clientHeight ? box.offsetTop - log.offsetTop : log.scrollHeight;
    }

    const said = memory.load();
    show({ kind: "greeting", text: settings.greeting });
    said.forEach(show);
    const ideas = el("div", "ideas");
    for (const idea of settings.suggestions) {
      ideas.appendChild(el("button", "", idea)).onclick = () => ask(idea);
    }
    if (!said.length && settings.suggestions.length) log.append(ideas);

    async function ask(question) {
      ideas.remove();
      const earlier = said.filter((m) => m.kind === "mine").slice(-2).map((m) => m.text);
      add({ kind: "mine", text: question });
      send.disabled = true;
      const waiting = log.appendChild(el("div", "msg bot", t.thinking));
      log.scrollTop = log.scrollHeight;
      let reply;
      try {
        const response = await fetch(`${server}/api/ask`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question, earlier }),
          signal: AbortSignal.timeout(70000),
        });
        reply = await response.json();
        if (!reply.kind) throw new Error();
      } catch {
        reply = { kind: "unavailable", text: t.unavailable };
      }
      waiting.remove();
      send.disabled = false;
      add(reply);
    }

    function add(message) {
      said.push(message);
      memory.save(said);
      show(message);
    }

    function toggle(visible) {
      panel.hidden = !visible;
      open.hidden = visible;
      (visible ? input : open).focus();
      log.scrollTop = log.scrollHeight;
    }
    open.onclick = () => toggle(true);
    close.onclick = () => toggle(false);
    panel.addEventListener("keydown", (e) => e.key === "Escape" && toggle(false));
    form.onsubmit = (e) => {
      e.preventDefault();
      const question = input.value.trim();
      if (!question || send.disabled) return;
      input.value = "";
      ask(question);
    };
    document.body.append(host);
  }

  fetch(`${server}/api/settings`)
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then(start)
    .catch(() => console.warn("The chat could not start. Is this website in the list of allowed ones?"));
})();
