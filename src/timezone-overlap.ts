import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  CITY_OPTIONS,
  clampDurationMin,
  clampStartToOverlap,
  defaultPeople,
  findOverlap,
  formatInviteText,
  formatLocalTime,
  isValidTimeZone,
  localDayUtcRange,
  todayYmd,
  type OverlapMode,
  type OverlapResult,
  type Person,
  type UtcRange,
} from "./lib/timezoneOverlap";
import { formatSoftPaste, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const peopleList = document.querySelector<HTMLElement>("#people-list");
const meetDate = document.querySelector<HTMLInputElement>("#meet-date");
const addButton = document.querySelector<HTMLButtonElement>("#add-person");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");
const copyButton = document.querySelector<HTMLButtonElement>("#copy");
const meta = document.querySelector<HTMLElement>("#meta");
const timeline = document.querySelector<HTMLElement>("#timeline");
const startSlider = document.querySelector<HTMLInputElement>("#start-slider");
const startLabel = document.querySelector<HTMLElement>("#start-label");
const invitePreview = document.querySelector<HTMLElement>("#invite-preview");
const cityZones = document.querySelector<HTMLDataListElement>("#city-zones");

let people: Person[] = defaultPeople();
let startMs = Date.now();
let copyLabelTimeoutId: number | undefined;
let metaRestoreTimeoutId: number | undefined;
let lastStatus = "";
let copyGeneration = 0;
let cachedOverlap: OverlapResult = { ranges: [], personRanges: [] };
let cachedDay: UtcRange = { startMs: 0, endMs: 1 };
let scrubRaf = 0;

function setStatus(message: string): void {
  lastStatus = message;
  if (meta) {
    meta.textContent = message;
  }
}

function selectedMode(): OverlapMode {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="mode"]:checked',
  );
  return checked?.value === "awake" ? "awake" : "work";
}

function selectedDuration(): number {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="duration"]:checked',
  );
  return clampDurationMin(Number(checked?.value || 30));
}

function fillCityList(): void {
  if (!cityZones) {
    return;
  }
  cityZones.replaceChildren();
  for (const city of CITY_OPTIONS) {
    const opt = document.createElement("option");
    opt.value = `${city.label} (${city.timeZone})`;
    cityZones.appendChild(opt);
  }
}

function resolveZoneInput(raw: string): string {
  const trimmed = raw.trim();
  const wrapped = /\(([^)]+)\)\s*$/.exec(trimmed);
  if (wrapped?.[1] && isValidTimeZone(wrapped[1])) {
    return wrapped[1];
  }
  const hit = CITY_OPTIONS.find(
    (c) =>
      c.label.toLowerCase() === trimmed.toLowerCase() ||
      c.timeZone.toLowerCase() === trimmed.toLowerCase(),
  );
  if (hit) {
    return hit.timeZone;
  }
  return trimmed;
}

function renderPeople(): void {
  if (!peopleList) {
    return;
  }
  peopleList.replaceChildren();
  people.forEach((person) => {
    const row = document.createElement("div");
    row.className = "person-row";
    row.innerHTML = `
      <input class="person-label" data-id="${person.id}" type="text" value="${escapeAttr(person.label)}" aria-label="Name" />
      <input class="person-zone" data-id="${person.id}" type="text" list="city-zones" value="${escapeAttr(person.timeZone)}" aria-label="Time zone" />
      <button type="button" class="btn-secondary person-remove" data-id="${person.id}" ${people.length <= 1 ? "disabled" : ""}>Remove</button>
    `;
    peopleList.appendChild(row);
  });
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

function readPeopleFromDom(): void {
  if (!peopleList) {
    return;
  }
  const next: Person[] = [];
  peopleList.querySelectorAll<HTMLElement>(".person-row").forEach((row) => {
    const id = row.querySelector<HTMLInputElement>(".person-label")?.dataset.id;
    const label =
      row.querySelector<HTMLInputElement>(".person-label")?.value.trim() ||
      "Person";
    const zoneRaw =
      row.querySelector<HTMLInputElement>(".person-zone")?.value || "";
    const existing = people.find((p) => p.id === id);
    if (!existing || !id) {
      return;
    }
    next.push({
      ...existing,
      label,
      timeZone: resolveZoneInput(zoneRaw),
    });
  });
  if (next.length > 0) {
    people = next;
  }
}

function dayAnchorUtc(dateYmd: string): UtcRange {
  for (const p of people) {
    if (isValidTimeZone(p.timeZone)) {
      return localDayUtcRange(dateYmd, p.timeZone);
    }
  }
  return localDayUtcRange(dateYmd, "UTC");
}

function updateScrubUi(durationMin: number): void {
  const invite = formatInviteText({
    people,
    dateYmd: meetDate?.value || todayYmd(),
    startMs,
    durationMin,
  });
  if (invitePreview) {
    invitePreview.textContent = invite;
  }
  if (startLabel) {
    startLabel.textContent = `Starts ${formatLocalTime(startMs, "UTC")} UTC · ${durationMin} min`;
  }
  const needle = timeline?.querySelector<HTMLElement>(".timeline-needle");
  const span = Math.max(1, cachedDay.endMs - cachedDay.startMs);
  if (needle) {
    needle.style.left = `${((startMs - cachedDay.startMs) / span) * 100}%`;
  }
}

function applySliderProposal(durationMin: number): void {
  if (!startSlider) {
    return;
  }
  const span = Math.max(1, cachedDay.endMs - cachedDay.startMs);
  const proposed =
    cachedDay.startMs + (Number(startSlider.value) / 1439) * span;
  startMs = clampStartToOverlap(proposed, durationMin, cachedOverlap.ranges);
  const clampedSlider = Math.round(((startMs - cachedDay.startMs) / span) * 1439);
  startSlider.value = String(Math.min(1439, Math.max(0, clampedSlider)));
  updateScrubUi(durationMin);
}

function recompute(): void {
  readPeopleFromDom();
  const dateYmd = meetDate?.value || todayYmd();
  const invalid = people.find((p) => !isValidTimeZone(p.timeZone));
  if (invalid) {
    setStatus(`Unknown time zone: ${invalid.timeZone}`);
    if (copyButton) {
      copyButton.disabled = true;
    }
    return;
  }
  const mode = selectedMode();
  const durationMin = selectedDuration();
  cachedOverlap = findOverlap(people, dateYmd, mode);
  cachedDay = dayAnchorUtc(dateYmd);
  const span = Math.max(1, cachedDay.endMs - cachedDay.startMs);

  if (startSlider) {
    const proposed =
      cachedDay.startMs + (Number(startSlider.value) / 1439) * span;
    startMs = clampStartToOverlap(
      proposed,
      durationMin,
      cachedOverlap.ranges,
    );
    const clampedSlider = Math.round(
      ((startMs - cachedDay.startMs) / span) * 1439,
    );
    startSlider.value = String(Math.min(1439, Math.max(0, clampedSlider)));
  }

  renderTimeline(cachedOverlap, cachedDay);
  updateScrubUi(durationMin);
  if (copyButton) {
    copyButton.disabled = people.length === 0;
  }
  const totalOverlapMs = cachedOverlap.ranges.reduce(
    (s, r) => s + (r.endMs - r.startMs),
    0,
  );
  if (cachedOverlap.ranges.length === 0) {
    setStatus(`No shared ${mode} overlap on ${dateYmd}.`);
  } else if (totalOverlapMs < durationMin * 60_000) {
    setStatus(
      `Overlap shorter than ${durationMin} min on ${dateYmd} — scrub snaps to the longest window.`,
    );
  } else {
    setStatus(
      `${cachedOverlap.ranges.length} overlap window${cachedOverlap.ranges.length === 1 ? "" : "s"} · ${people.length} people`,
    );
  }
}

function renderTimeline(overlap: OverlapResult, day: UtcRange): void {
  if (!timeline) {
    return;
  }
  timeline.replaceChildren();
  const span = Math.max(1, day.endMs - day.startMs);
  const mode = selectedMode();
  people.forEach((person) => {
    const row = document.createElement("div");
    row.className = "timeline-row";
    const name = document.createElement("div");
    name.className = "timeline-name";
    name.textContent = person.label;
    const track = document.createElement("div");
    track.className = "timeline-track";
    const pr = overlap.personRanges.find((p) => p.personId === person.id);
    for (const range of pr?.ranges ?? []) {
      const band = document.createElement("div");
      band.className = `timeline-band timeline-band--${mode}`;
      band.style.left = `${((range.startMs - day.startMs) / span) * 100}%`;
      band.style.width = `${((range.endMs - range.startMs) / span) * 100}%`;
      track.appendChild(band);
    }
    row.appendChild(name);
    row.appendChild(track);
    timeline.appendChild(row);
  });

  // Overlay shares the same 2-col grid so % aligns with track, not full row.
  const overlay = document.createElement("div");
  overlay.className = "timeline-overlay";
  const spacer = document.createElement("div");
  spacer.className = "timeline-overlay-spacer";
  const trackOverlay = document.createElement("div");
  trackOverlay.className = "timeline-overlay-track";
  for (const range of overlap.ranges) {
    const mark = document.createElement("div");
    mark.className = "timeline-overlap";
    mark.style.left = `${((range.startMs - day.startMs) / span) * 100}%`;
    mark.style.width = `${((range.endMs - range.startMs) / span) * 100}%`;
    trackOverlay.appendChild(mark);
  }
  const needle = document.createElement("div");
  needle.className = "timeline-needle";
  needle.style.left = `${((startMs - day.startMs) / span) * 100}%`;
  trackOverlay.appendChild(needle);
  overlay.appendChild(spacer);
  overlay.appendChild(trackOverlay);
  timeline.appendChild(overlay);
}

function addPerson(): void {
  if (people.length >= 8) {
    setStatus(ui.util!.timezone.maxPeople);
    return;
  }
  readPeopleFromDom();
  const n = people.length + 1;
  people.push({
    id: `p${Date.now()}`,
    label: `Person ${n}`,
    timeZone: "UTC",
    awakeStartMin: 8 * 60,
    awakeEndMin: 22 * 60,
    workStartMin: 9 * 60,
    workEndMin: 17 * 60,
  });
  renderPeople();
  recompute();
}

function removePerson(id: string): void {
  if (people.length <= 1) {
    return;
  }
  readPeopleFromDom();
  people = people.filter((p) => p.id !== id);
  renderPeople();
  recompute();
}

function setRadio(name: string, value: string): void {
  const el = document.querySelector<HTMLInputElement>(
    `input[name="${name}"][value="${value}"]`,
  );
  if (el) {
    el.checked = true;
  }
}

function clearAll(): void {
  people = defaultPeople();
  if (meetDate) {
    meetDate.value = todayYmd(
      Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    );
  }
  setRadio("mode", "work");
  setRadio("duration", "30");
  if (startSlider) {
    startSlider.value = "720";
  }
  if (invitePreview) {
    invitePreview.textContent = "";
  }
  if (startLabel) {
    startLabel.textContent = "";
  }
  if (copyButton) {
    copyButton.textContent = ui.util!.timezone.copyInvite;
  }
  renderPeople();
  setStatus("");
  recompute();
}

function showCopyFailure(): void {
  if (!copyButton || !meta) {
    return;
  }
  copyButton.textContent = ui.copyFailed;
  meta.textContent =
    ui.util!.timezone.clipboardDenied;
  window.clearTimeout(copyLabelTimeoutId);
  copyLabelTimeoutId = window.setTimeout(() => {
    copyButton.textContent = ui.util!.timezone.copyInvite;
  }, 2000);
  window.clearTimeout(metaRestoreTimeoutId);
  metaRestoreTimeoutId = window.setTimeout(() => {
    meta.textContent = lastStatus;
  }, 2000);
}

function copyInvite(): void {
  const text = invitePreview?.textContent || "";
  if (!text || !copyButton) {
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
      if (generation !== copyGeneration) {
        return;
      }
      copyButton.textContent = ui.copied;
      window.clearTimeout(copyLabelTimeoutId);
      copyLabelTimeoutId = window.setTimeout(() => {
        copyButton.textContent = ui.util!.timezone.copyInvite;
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

function onSliderInput(): void {
  const durationMin = selectedDuration();
  if (scrubRaf) {
    cancelAnimationFrame(scrubRaf);
  }
  scrubRaf = requestAnimationFrame(() => {
    scrubRaf = 0;
    applySliderProposal(durationMin);
  });
}

peopleList?.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  if (target.classList.contains("person-remove")) {
    const id = target.dataset.id;
    if (id) {
      removePerson(id);
    }
  }
});
peopleList?.addEventListener("change", () => recompute());
peopleList?.addEventListener("focusout", () => recompute());

addButton?.addEventListener("click", addPerson);
clearButton?.addEventListener("click", clearAll);
copyButton?.addEventListener("click", copyInvite);
meetDate?.addEventListener("change", recompute);
startSlider?.addEventListener("input", onSliderInput);
startSlider?.addEventListener("change", () => recompute());
document.querySelectorAll('input[name="mode"], input[name="duration"]').forEach((el) => {
  el.addEventListener("change", recompute);
});

fillCityList();
if (meetDate) {
  meetDate.value = todayYmd(
    Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  );
}
renderPeople();
recompute();
