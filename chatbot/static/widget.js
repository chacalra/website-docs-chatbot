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
  };

  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; margin: 0; font-family: "Figtree", "Inter", system-ui, -apple-system, "Segoe UI", sans-serif; }
    button { font: inherit; cursor: pointer; border: 0; }
    button:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    svg { width: 24px; height: 24px; fill: currentColor; display: block; }
    [hidden] { display: none !important; }

    .open { position: fixed; right: 22px; bottom: 22px; z-index: 2147483000; width: 64px; height: 64px; border-radius: 50%;
      display: grid; place-items: center; background: var(--accent); color: var(--on-accent);
      box-shadow: 0 2px 6px #0002, 0 10px 28px #0004; transition: transform .18s; animation: pop .35s ease-out; }
    .open:hover { transform: scale(1.07); }
    .open svg { width: 30px; height: 30px; }

    .panel { position: fixed; right: 22px; bottom: 22px; z-index: 2147483000; width: min(392px, calc(100vw - 44px));
      height: min(650px, calc(100dvh - 44px)); display: flex; flex-direction: column; overflow: hidden; background: #fff;
      color: #231f1d; border-radius: 20px; box-shadow: 0 2px 8px #0001, 0 18px 60px #0005; font-size: 16px; line-height: 1.45;
      transform-origin: 100% 100%; animation: grow .28s cubic-bezier(.2, .9, .3, 1.15); }
    header { display: flex; align-items: center; gap: 12px; padding: 11px 12px 11px 18px; background: var(--accent); color: var(--on-accent); }
    header > i { flex: none; width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; background: #ffffff2e; font-size: 18px; font-style: normal; font-weight: 700; }
    header > div { flex: 1; min-width: 0; font-size: 17px; font-weight: 700; line-height: 1.25; }
    header small { display: block; font-size: 13.5px; font-weight: 500; opacity: .92; }
    header button { background: none; color: inherit; padding: 7px; border-radius: 10px; }
    header button:hover { background: #ffffff2e; }
    header button:focus-visible { outline-color: var(--on-accent); }
    .demo { background: #231f1d; color: #fff; font-size: 13.5px; font-weight: 500; padding: 6px 18px; }

    .log { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; background: #f8f6f4; }
    .log > * { flex: none; }
    .msg { max-width: 90%; padding: 10px 15px; border-radius: 18px; overflow-wrap: anywhere; white-space: pre-line; animation: rise .25s ease-out; }
    .bot { align-self: flex-start; background: #fff; border-bottom-left-radius: 5px; box-shadow: 0 1px 3px #0000001f; }
    .mine { align-self: flex-end; background: var(--accent); color: var(--on-accent); border-bottom-right-radius: 5px; }

    .dots { display: flex; align-items: center; gap: 5px; height: 43px; }
    .dots i { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); animation: dot 1.1s infinite; }
    .dots i:nth-child(2) { animation-delay: .16s; }
    .dots i:nth-child(3) { animation-delay: .32s; }
    .dots span { margin-left: 5px; color: #6b635e; font-size: 14.5px; }

    .source { display: flex; gap: 11px; margin-top: 10px; padding: 10px 12px; border-radius: 12px; background: #f8f6f4; font-size: 14px; line-height: 1.4; white-space: normal; }
    .source > b { flex: none; align-self: flex-start; min-width: 40px; padding: 10px 5px 5px; border-radius: 5px 12px 5px 5px; background: var(--accent); color: var(--on-accent); font-size: 11px; font-weight: 700; letter-spacing: .4px; text-align: center; }
    .source strong { display: block; font-weight: 600; }
    .source small { display: block; font-size: 13.5px; color: #6b635e; }
    .source q { display: block; margin-top: 5px; font-style: italic; color: #4b4440; }

    .contact { margin-top: 10px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; white-space: normal; }
    .contact span { width: 100%; }
    .contact a { padding: 7px 15px; border-radius: 18px; border: 1.5px solid var(--accent); color: inherit; font-weight: 600; font-size: 15px; text-decoration: none; }
    .contact a:hover { background: var(--accent); color: var(--on-accent); }
    .ideas { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
    .ideas button { padding: 8px 15px; border-radius: 18px; background: #fff; color: inherit; border: 1.5px solid var(--accent); text-align: left; }
    .ideas button:hover { background: var(--accent); color: var(--on-accent); }

    form { display: flex; gap: 6px; margin: 10px 12px 7px; padding: 3px; border: 1.5px solid #cfc6bf; border-radius: 26px; }
    form:focus-within { border-color: var(--accent); }
    input { flex: 1; min-width: 0; font: inherit; font-size: 16px; padding: 8px 6px 8px 14px; border: 0; outline: 0; background: none; color: inherit; }
    input::placeholder { color: #857b74; }
    form button { width: 42px; height: 42px; border-radius: 50%; background: var(--accent); color: var(--on-accent); display: grid; place-items: center; }
    form button:disabled { opacity: .45; cursor: default; }
    form svg { width: 21px; height: 21px; }
    .notice { padding: 0 14px 9px; font-size: 12px; line-height: 1.3; color: #6b635e; text-align: center; }

    @keyframes grow { from { opacity: 0; transform: translateY(14px) scale(.88); } }
    @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
    @keyframes pop { from { opacity: 0; transform: scale(.4); } }
    @keyframes dot { 0%, 60%, 100% { transform: none; opacity: .35; } 30% { transform: translateY(-5px); opacity: 1; } }
    @media (max-width: 480px) {
      .panel { inset: 0; width: 100%; height: 100dvh; border-radius: 0; }
      header { padding-top: max(11px, env(safe-area-inset-top)); }
      .notice { padding-bottom: max(9px, env(safe-area-inset-bottom)); }
    }
    @media (prefers-reduced-motion: reduce) { *, .open, .panel, .msg { animation: none !important; transition: none !important; } }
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
    header.append(el("i", "", [...settings.name][0].toUpperCase()));
    header.appendChild(el("div", "", settings.name)).append(el("small", "", t.subtitle));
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
      for (const s of message.sources || []) {
        const source = box.appendChild(el("div", "source"));
        source.append(el("b", "", s.document.split(".").pop().toUpperCase()));
        const words = source.appendChild(el("div"));
        words.append(el("strong", "", `${t.source}: ${s.document}${s.page ? `, ${t.page}\u00a0${s.page}` : ""}`));
        if (s.section) words.append(el("small", "", s.section));
        if (s.quote) words.append(el("q", "", s.quote));
      }
      if (["unknown", "busy", "unavailable"].includes(message.kind)) {
        const contact = box.appendChild(el("div", "contact"));
        if (message.kind === "unknown") contact.append(el("span", "", t.contact));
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
      const waiting = log.appendChild(el("div", "msg bot dots"));
      waiting.append(el("i"), el("i"), el("i"), el("span", "", t.thinking));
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
      // On a phone, focusing the box would cover the chat with the keyboard.
      if (!visible) open.focus();
      else if (matchMedia("(pointer: fine)").matches) input.focus();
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
