import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  defaultPeople,
  formatChatSummary,
  formatCents,
  parseMoneyToCents,
  parsePasteLines,
  splitBill,
  type ExtraInput,
  type LineItem,
  type MoneyMode,
  type Person,
  type SplitBillResult,
} from "./lib/receiptSplitter";
import { formatSoftPaste, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const peopleList = document.querySelector<HTMLElement>("#people-list");
const itemsList = document.querySelector<HTMLElement>("#items-list");
const addPersonBtn = document.querySelector<HTMLButtonElement>("#add-person");
const addItemBtn = document.querySelector<HTMLButtonElement>("#add-item");
const importPasteBtn = document.querySelector<HTMLButtonElement>("#import-paste");
const pasteArea = document.querySelector<HTMLTextAreaElement>("#paste");
const taxValue = document.querySelector<HTMLInputElement>("#tax-value");
const tipValue = document.querySelector<HTMLInputElement>("#tip-value");
const splitBtn = document.querySelector<HTMLButtonElement>("#split");
const copyBtn = document.querySelector<HTMLButtonElement>("#copy");
const clearBtn = document.querySelector<HTMLButtonElement>("#clear");
const meta = document.querySelector<HTMLElement>("#meta");
const summary = document.querySelector<HTMLElement>("#summary");
const preview = document.querySelector<HTMLElement>("#preview");

let people: Person[] = defaultPeople();
let items: LineItem[] = [
  { id: "i1", label: "Item", amountCents: 0, personIds: [people[0]!.id] },
];
let lastSummary = "";
let lastStatus = "";
let copyGeneration = 0;

function setStatus(message: string): void {
  lastStatus = message;
  if (meta) {
    meta.textContent = message;
  }
}

function modeOf(name: string): MoneyMode {
  const checked = document.querySelector<HTMLInputElement>(
    `input[name="${name}"]:checked`,
  );
  return checked?.value === "fixed" ? "fixed" : "percent";
}

function setMode(name: string, mode: MoneyMode): void {
  const el = document.querySelector<HTMLInputElement>(
    `input[name="${name}"][value="${mode}"]`,
  );
  if (el) {
    el.checked = true;
  }
}

function extras(): { tax: ExtraInput; tip: ExtraInput } {
  return {
    tax: {
      mode: modeOf("tax-mode"),
      value: Number(taxValue?.value || 0),
    },
    tip: {
      mode: modeOf("tip-mode"),
      value: Number(tipValue?.value || 0),
    },
  };
}

function renderPeople(): void {
  if (!peopleList) {
    return;
  }
  peopleList.replaceChildren();
  for (const person of people) {
    const row = document.createElement("div");
    row.className = "person-row person-row--receipt";
    row.innerHTML = `
      <input type="text" data-pid="${person.id}" class="person-name" value="${escapeAttr(person.name)}" aria-label="Person name" />
      <button type="button" class="btn-secondary remove-person" data-pid="${person.id}" ${people.length <= 1 ? "disabled" : ""}>Remove</button>
    `;
    peopleList.appendChild(row);
  }
}

function renderItems(): void {
  if (!itemsList) {
    return;
  }
  itemsList.replaceChildren();
  for (const item of items) {
    const row = document.createElement("div");
    row.className = "item-row";
    const checks = people
      .map(
        (p) => `
      <label class="check-row">
        <input type="checkbox" data-iid="${item.id}" data-pid="${p.id}" ${item.personIds.includes(p.id) ? "checked" : ""} />
        ${escapeAttr(p.name)}
      </label>`,
      )
      .join("");
    row.innerHTML = `
      <input type="text" class="item-label" data-iid="${item.id}" value="${escapeAttr(item.label)}" aria-label="Item" />
      <input type="text" class="item-amount" data-iid="${item.id}" value="${(item.amountCents / 100).toFixed(2)}" inputmode="decimal" aria-label="Amount" />
      <div class="item-people">${checks}</div>
      <button type="button" class="btn-secondary remove-item" data-iid="${item.id}">Remove</button>
    `;
    itemsList.appendChild(row);
  }
}

function renderPreview(result: SplitBillResult): void {
  if (!preview) {
    return;
  }
  preview.replaceChildren();
  const table = document.createElement("table");
  table.className = "split-preview";
  const thead = document.createElement("thead");
  thead.innerHTML =
    "<tr><th>Person</th><th>Subtotal</th><th>Tax</th><th>Tip</th><th>Total</th></tr>";
  table.appendChild(thead);
  const tbody = document.createElement("tbody");
  for (const share of result.perPerson) {
    const name = people.find((p) => p.id === share.personId)?.name || share.personId;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeAttr(name)}</td>
      <td>${formatCents(share.subtotalCents)}</td>
      <td>${formatCents(share.taxCents)}</td>
      <td>${formatCents(share.tipCents)}</td>
      <td>${formatCents(share.totalCents)}</td>
    `;
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  preview.appendChild(table);
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

function syncFromDom(): void {
  if (peopleList) {
    peopleList.querySelectorAll<HTMLInputElement>(".person-name").forEach((el) => {
      const id = el.dataset.pid;
      const person = people.find((p) => p.id === id);
      if (person) {
        person.name = el.value.trim() || "Person";
      }
    });
  }
  if (itemsList) {
    itemsList.querySelectorAll<HTMLElement>(".item-row").forEach((row) => {
      const id = row.querySelector<HTMLInputElement>(".item-label")?.dataset.iid;
      const item = items.find((i) => i.id === id);
      if (!item) {
        return;
      }
      item.label =
        row.querySelector<HTMLInputElement>(".item-label")?.value.trim() ||
        "Item";
      const amountRaw =
        row.querySelector<HTMLInputElement>(".item-amount")?.value || "0";
      item.amountCents = parseMoneyToCents(amountRaw) ?? 0;
      const ids: string[] = [];
      row.querySelectorAll<HTMLInputElement>("input[type=checkbox]").forEach((cb) => {
        if (cb.checked && cb.dataset.pid) {
          ids.push(cb.dataset.pid);
        }
      });
      item.personIds = ids;
    });
  }
}

function runSplit(): void {
  syncFromDom();
  const ex = extras();
  const result = splitBill({ people, items, extras: ex });
  lastSummary = formatChatSummary(result, people, ex);
  if (summary) {
    summary.textContent = lastSummary;
  }
  renderPreview(result);
  setStatus(
    `Subtotal ${formatCents(result.subtotalCents)} · tax ${formatCents(result.taxCents)} · tip ${formatCents(result.tipCents)} · total ${formatCents(result.grandTotalCents)}`,
  );
}

function addPerson(): void {
  if (people.length >= 12) {
    setStatus(ui.util!.receipt.maxPeople);
    return;
  }
  syncFromDom();
  people.push({ id: `p${Date.now()}`, name: `Person ${people.length + 1}` });
  renderPeople();
  renderItems();
  runSplit();
}

function removePerson(id: string): void {
  if (people.length <= 1) {
    return;
  }
  syncFromDom();
  people = people.filter((p) => p.id !== id);
  for (const item of items) {
    item.personIds = item.personIds.filter((pid) => pid !== id);
  }
  renderPeople();
  renderItems();
  runSplit();
}

function addItem(): void {
  syncFromDom();
  items.push({
    id: `i${Date.now()}`,
    label: "Item",
    amountCents: 0,
    personIds: people[0] ? [people[0].id] : [],
  });
  renderItems();
  runSplit();
}

function removeItem(id: string): void {
  syncFromDom();
  items = items.filter((i) => i.id !== id);
  renderItems();
  runSplit();
}

function importPaste(): void {
  const rows = parsePasteLines(pasteArea?.value || "");
  if (rows.length === 0) {
    setStatus(ui.util!.receipt.noParsable);
    return;
  }
  syncFromDom();
  for (const row of rows) {
    items.push({
      id: `i${Date.now()}-${items.length}`,
      label: row.label,
      amountCents: row.amountCents,
      personIds: people[0] ? [people[0].id] : [],
    });
  }
  renderItems();
  runSplit();
}

function clearAll(): void {
  people = defaultPeople();
  items = [
    { id: "i1", label: "Item", amountCents: 0, personIds: [people[0]!.id] },
  ];
  if (pasteArea) {
    pasteArea.value = "";
  }
  if (taxValue) {
    taxValue.value = "8.875";
  }
  if (tipValue) {
    tipValue.value = "20";
  }
  setMode("tax-mode", "percent");
  setMode("tip-mode", "percent");
  if (summary) {
    summary.textContent = "";
  }
  if (preview) {
    preview.replaceChildren();
  }
  lastSummary = "";
  renderPeople();
  renderItems();
  setStatus("");
}

function showCopyFailure(): void {
  if (!copyBtn || !meta) {
    return;
  }
  copyBtn.textContent = ui.copyFailed;
  meta.textContent = ui.clipboardDenied;
  window.setTimeout(() => {
    copyBtn.textContent = ui.util!.receipt.copySummary;
  }, 2000);
  window.setTimeout(() => {
    meta.textContent = lastStatus;
  }, 2000);
}

function copySummary(): void {
  // Always recompute so edits never copy a stale summary.
  runSplit();
  const text = lastSummary || summary?.textContent || "";
  if (!text) {
    return;
  }
  const clipboard = navigator.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    showCopyFailure();
    return;
  }
  const generation = ++copyGeneration;
  void clipboard.writeText(text).then(
    () => {
      if (generation !== copyGeneration || !copyBtn) {
        return;
      }
      copyBtn.textContent = ui.copied;
      window.setTimeout(() => {
        copyBtn.textContent = ui.util!.receipt.copySummary;
      }, 1200);
    },
    () => {
      if (generation !== copyGeneration) {
        return;
      }
      showCopyFailure();
    },
  );
}

peopleList?.addEventListener("click", (event) => {
  const t = event.target as HTMLElement;
  if (t.classList.contains("remove-person") && t.dataset.pid) {
    removePerson(t.dataset.pid);
  }
});
itemsList?.addEventListener("click", (event) => {
  const t = event.target as HTMLElement;
  if (t.classList.contains("remove-item") && t.dataset.iid) {
    removeItem(t.dataset.iid);
  }
});
peopleList?.addEventListener("input", runSplit);
itemsList?.addEventListener("input", runSplit);
itemsList?.addEventListener("change", runSplit);
taxValue?.addEventListener("input", runSplit);
tipValue?.addEventListener("input", runSplit);
document.querySelectorAll('input[name="tax-mode"], input[name="tip-mode"]').forEach((el) => {
  el.addEventListener("change", runSplit);
});

addPersonBtn?.addEventListener("click", addPerson);
addItemBtn?.addEventListener("click", addItem);
importPasteBtn?.addEventListener("click", importPaste);
splitBtn?.addEventListener("click", runSplit);
copyBtn?.addEventListener("click", copySummary);
clearBtn?.addEventListener("click", clearAll);

renderPeople();
renderItems();
runSplit();
