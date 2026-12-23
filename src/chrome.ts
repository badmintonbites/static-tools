import "./styles/main.css";

const PASTE_KEY = "localpaste.pendingPaste";

function bindToolsSheet(): void {
  const toggle = document.querySelector<HTMLButtonElement>("[data-tools]");
  const sheet = document.getElementById("tools-sheet");
  if (!toggle || !sheet) return;
  toggle.addEventListener("click", () => {
    const open = !sheet.classList.contains("is-on");
    sheet.classList.toggle("is-on", open);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  });
}

function pendingPaste(): string {
  try {
    return sessionStorage.getItem(PASTE_KEY) || "";
  } catch {
    return "";
  }
}

function storePaste(value: string): void {
  try {
    if (value.trim()) sessionStorage.setItem(PASTE_KEY, value);
    else sessionStorage.removeItem(PASTE_KEY);
  } catch {
    /* ignore quota / private mode */
  }
}

function fillToolPaste(): void {
  const paste = pendingPaste();
  if (!paste) return;
  const input =
    document.querySelector<HTMLTextAreaElement>("#input") ||
    document.querySelector<HTMLTextAreaElement>("#before");
  if (!input || input.value.trim()) return;
  input.value = paste;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  try {
    sessionStorage.removeItem(PASTE_KEY);
  } catch {
    /* ignore */
  }
}

function bindHomePaste(): void {
  const paste = document.querySelector<HTMLTextAreaElement>("#home-paste");
  const suggest = document.getElementById("home-suggest");
  const sample = document.getElementById("home-sample");
  if (!paste || !suggest) return;

  const sync = () => {
    suggest.classList.toggle("is-on", paste.value.trim().length > 0);
    storePaste(paste.value);
  };

  paste.addEventListener("input", sync);
  sample?.addEventListener("click", () => {
    paste.value =
      "**Launch notes**[1]\n\nShip Friday. Keep the demo quiet.\n\n- Draft the customer email\n- Cut the extra slides";
    sync();
    paste.focus();
  });

  document.querySelectorAll<HTMLAnchorElement>("[data-handoff]").forEach((link) => {
    link.addEventListener("click", () => storePaste(paste.value));
  });
  document.querySelectorAll<HTMLAnchorElement>(".tools-sheet a").forEach((link) => {
    link.addEventListener("click", () => storePaste(paste.value));
  });
}

bindToolsSheet();
bindHomePaste();
queueMicrotask(fillToolPaste);
