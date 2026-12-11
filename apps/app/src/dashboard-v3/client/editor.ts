/**
 * The editor's pointer interactions (mouse, pen, touch); the keyboard way is each card's panel
 * "…" and the + buttons in the drawer, this only adds the pointer. As in v2, without resizing:
 * every widget has its fixed size.
 *
 * - Move: a card is dragged by its handle ⠿. It moves in the DOM while dragging, so CSS grid
 *   reflows the others around it. The form's fields in DOM order are the draft, so the drop
 *   only posts `moved:<id>`.
 * - Add: a widget is dragged out of the drawer (which closes as the drag starts); a placeholder
 *   of its size shows where it lands; the drop posts `add:<name>:<index>`.
 * - Remove: a card dropped on the floating button ("Hier ablegen zum Entfernen").
 *
 * Cards hold iframes, and moving an iframe in the DOM normally reloads it. Where the browser
 * has `moveBefore` (it keeps an element's state while moving it), cards are moved with it, so a
 * widget keeps its content during a drag; elsewhere it loads again.
 *
 * Escape cancels a drag. The server checks every change and answers with the workspace drawn
 * anew. Listeners are on the document, so they keep working after htmx swaps the workspace.
 *
 * Also here: the drawer's search, the panels' position field and selects (committed on Enter
 * or change), keeping the JSON panel open across swaps, and moving the focus where the answer
 * says (data-focus; inside a card's panel: reopened).
 */

declare const htmx: {
  ajax(
    verb: string,
    path: string,
    context: { source: string; target: string; swap: string; values: Record<string, string> },
  ): Promise<void>;
};

const EDIT = "/dashboard-v3/edit";
const CARD = "#dv3-grid > [data-widget]";

const grid = () => document.getElementById("dv3-grid");

/** post the editor form (the draft) with a change; the answer replaces the workspace */
const post = (op: string) =>
  void htmx.ajax("POST", EDIT, { source: "#dv3-editor", target: "#dv3-workspace", swap: "outerHTML", values: { op } });

type MovableParent = Element & { moveBefore?: (node: Node, child: Node | null) => void };

/** put `el` before `next` in `parent`, keeping its iframe alive where the browser can */
const putBefore = (parent: MovableParent, el: Element, next: Element | null) => {
  if (parent.moveBefore && el.isConnected) {
    try {
      parent.moveBefore(el, next);
      return;
    } catch {
      // not movable here (e.g. from outside the document): insert it
    }
  }
  parent.insertBefore(el, next);
};

// ---- move and add ----

interface Drag {
  readonly kind: "move" | "add";
  /** the card's id, or the name of the widget to add */
  readonly key: string;
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  /** what shows in the grid where it would land: the card itself, or a placeholder */
  readonly marker: HTMLElement;
  /** what came after the card, to put it back when nothing changes */
  readonly home: Element | null;
  readonly title: string;
  started: boolean;
  label?: HTMLElement;
  /** a card over the floating button: dropping removes it */
  overRemove: boolean;
}

let drag: Drag | undefined;

/** the cards in the grid, in order, with the placeholder of a new one */
const slots = (g: HTMLElement) => Array.from(g.querySelectorAll<HTMLElement>(":scope > [data-widget], :scope > .dv3-placeholder"));

/** put the marker where the pointer says: before or after the card under it, or by reading order */
const placeMarker = (d: Drag, g: HTMLElement, x: number, y: number) => {
  const under = document.elementsFromPoint(x, y);
  d.overRemove = d.kind === "move" && under.some((el) => el.closest("[data-remove-target]"));
  document.querySelector("[data-remove-target]")?.classList.toggle("is-drop-target", d.overRemove);
  d.marker.classList.toggle("is-removing", d.overRemove);
  if (d.overRemove) return;

  const zone = g.querySelector("[data-dropzone]");
  if (!under.some((el) => el === g || g.contains(el))) {
    // a new widget outside the grid is not dropped anywhere
    if (d.kind === "add") d.marker.remove();
    return;
  }
  const target = under.map((el) => el.closest<HTMLElement>(CARD)).find((el) => el && el !== d.marker);
  let next: Element | null;
  if (target) {
    // over a card: before or after it
    const rect = target.getBoundingClientRect();
    next = x < rect.left + rect.width / 2 ? target : target.nextElementSibling;
  } else if (under.some((el) => el.closest("[data-dropzone]"))) {
    next = zone;
  } else {
    // over free space (the end of a row, a gap): before the first card after it in reading order
    next =
      slots(g).find((el) => {
        if (el === d.marker) return false;
        const r = el.getBoundingClientRect();
        return r.top > y || (r.bottom >= y && r.left > x);
      }) ?? zone;
  }
  if (d.marker.nextElementSibling !== next || !d.marker.isConnected) putBefore(g, d.marker, next);
};

document.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || drag) return;
  const target = event.target as Element;
  const g = grid();
  if (!g) return;
  const base = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, started: false, overRemove: false };

  const card = target.closest(".widget__handle")?.closest<HTMLElement>(CARD);
  const item = target.closest<HTMLElement>("[data-catalog-name]");
  if (card?.dataset["widget"]) {
    drag = {
      ...base,
      kind: "move",
      key: card.dataset["widget"],
      marker: card,
      home: card.nextElementSibling,
      title: card.querySelector(".dv3-card__title")?.textContent ?? "",
    };
  } else if (item?.dataset["catalogName"] && !target.closest("button, a, input")) {
    const placeholder = document.createElement("div");
    placeholder.className = "dv3-placeholder";
    placeholder.setAttribute("aria-hidden", "true");
    placeholder.setAttribute("style", item.dataset["style"] ?? "");
    placeholder.dataset["size"] = item.dataset["size"] ?? "";
    drag = {
      ...base,
      kind: "add",
      key: item.dataset["catalogName"],
      marker: placeholder,
      home: null,
      title: item.querySelector(".dash-catalog-item__title")?.textContent ?? "",
    };
  } else {
    return;
  }
  event.preventDefault();
  (target as HTMLElement).setPointerCapture?.(event.pointerId);
});

document.addEventListener("pointermove", (event) => {
  const d = drag;
  const g = grid();
  if (!d || !g || event.pointerId !== d.pointerId) return;
  if (!d.started) {
    if (Math.hypot(event.clientX - d.startX, event.clientY - d.startY) < 5) return; // a click, not a drag
    d.started = true;
    document.body.classList.add("is-dragging-widget");
    if (d.kind === "move") {
      document.body.classList.add("is-moving-widget");
      d.marker.classList.add("is-dragging");
    } else {
      document.getElementById("dv3-drawer")?.hidePopover();
    }
    d.label = document.createElement("div");
    d.label.className = "dash-drag-label";
    d.label.setAttribute("aria-hidden", "true");
    d.label.textContent = d.title;
    (document.querySelector(".dash") ?? document.body).append(d.label);
  }
  d.label!.style.left = `${event.clientX}px`;
  d.label!.style.top = `${event.clientY}px`;
  placeMarker(d, g, event.clientX, event.clientY);
});

/** end the drag; `commit`: post what the drop changed, else put everything back */
const endDrag = (commit: boolean) => {
  const d = drag;
  const g = grid();
  drag = undefined;
  if (!d) return;
  d.label?.remove();
  document.body.classList.remove("is-dragging-widget", "is-moving-widget");
  document.querySelector("[data-remove-target]")?.classList.remove("is-drop-target");
  d.marker.classList.remove("is-dragging", "is-removing");
  if (!d.started || !g) return;

  if (d.kind === "move") {
    const moved = d.marker.nextElementSibling !== d.home;
    if (commit && d.overRemove) {
      post(`remove:${d.key}`);
    } else if (commit && moved) {
      post(`moved:${d.key}`);
    } else if (moved) {
      putBefore(g, d.marker, d.home);
    }
  } else {
    const index = d.marker.isConnected ? slots(g).indexOf(d.marker) : -1;
    d.marker.remove();
    if (commit && index !== -1) post(`add:${d.key}:${index}`);
  }
};

document.addEventListener("pointerup", (event) => {
  if (drag?.pointerId === event.pointerId) endDrag(true);
});

document.addEventListener("pointercancel", (event) => {
  if (drag?.pointerId === event.pointerId) endDrag(false);
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !drag) return;
  event.preventDefault();
  endDrag(false);
});

// ---- the drawer's search ----

document.addEventListener("input", (event) => {
  const input = event.target as HTMLInputElement;
  if (!input.matches("[data-catalog-search]")) return;
  const q = input.value.trim().toLocaleLowerCase("de");
  const list = input.closest("[popover]") ?? document;
  let any = false;
  for (const item of list.querySelectorAll<HTMLElement>("[data-catalog-name]")) {
    item.hidden = q !== "" && !(item.dataset["search"] ?? "").includes(q);
    any ||= !item.hidden;
  }
  for (const section of list.querySelectorAll<HTMLElement>("[data-category]")) {
    section.hidden = !section.querySelector("[data-catalog-name]:not([hidden])");
  }
  const empty = list.querySelector<HTMLElement>("[data-catalog-empty]");
  if (empty) empty.hidden = any;
});

// ---- the panel's position field and selects: committed on Enter or change ----

/** post the field's change once (Enter and the change event after it would both ask) */
const commit = (input: HTMLInputElement | HTMLSelectElement) => {
  const op = input.dataset["op"];
  if (!op) return;
  if (input instanceof HTMLInputElement) {
    if (input.value === input.defaultValue) return;
    input.defaultValue = input.value;
  }
  post(op);
};

document.addEventListener("keydown", (event) => {
  const input = event.target as HTMLElement;
  if (event.key !== "Enter" || !(input instanceof HTMLInputElement) || !input.dataset["op"]) return;
  // not the form's implicit submission: that would post without the change
  event.preventDefault();
  commit(input);
});

document.addEventListener("change", (event) => {
  // the position field when it loses focus, a param's select at once
  const input = event.target;
  if ((input instanceof HTMLInputElement || input instanceof HTMLSelectElement) && input.dataset["op"]) commit(input);
});

// ---- after a change ----

/** the JSON panel stays open across swaps once opened */
let jsonOpen = false;
document.addEventListener(
  "toggle",
  (event) => {
    const el = event.target as HTMLElement;
    if (el instanceof HTMLDetailsElement && el.matches("[data-keep-open]")) jsonOpen = el.open;
  },
  true,
);

document.addEventListener("htmx:afterSettle", () => {
  const workspace = document.getElementById("dv3-workspace");
  if (!workspace) return;
  if (jsonOpen) workspace.querySelector<HTMLDetailsElement>("[data-keep-open]")?.setAttribute("open", "");
  const focus = workspace.dataset["focus"];
  if (!focus) return;
  delete workspace.dataset["focus"];
  const target = document.getElementById(focus);
  // a control in a card's panel: open the panel again (under its "…" button), so the next
  // step is one more press
  const panel = target?.closest<HTMLElement>("[popover]");
  if (panel && !panel.matches(":popover-open")) {
    const opener = document.querySelector<HTMLElement>(`[popovertarget="${panel.id}"]`);
    try {
      panel.showPopover(opener ? ({ source: opener } as ShowPopoverOptions) : undefined);
    } catch {
      panel.showPopover();
    }
  }
  target?.focus();
  if (target instanceof HTMLInputElement) target.select();
});
