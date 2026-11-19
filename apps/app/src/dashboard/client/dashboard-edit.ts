/**
 * Dragging in the dashboard editor, with the pointer (mouse, pen, touch). The keyboard way is
 * each widget's menu "…" and the + buttons in the panel; this only adds the pointer.
 *
 * A widget is dragged by its handle ⠿, a new one from the panel (which closes as the drag
 * starts, so the whole grid shows). While dragging, the widget (or a placeholder for a new
 * one) moves to where it would land and the grid reflows around it, so the page shows what
 * will be stored. A widget dropped on the floating button ("Hier ablegen zum Entfernen") is
 * removed. On drop
 * the change is posted with htmx (/dashboard/edit/move, add, remove); the server applies it
 * and answers with the new workspace. Listeners are on the document, so they keep working
 * after htmx swaps the workspace.
 */

import { COLUMNS, positionsOf, rowCount } from "../positions.js";

declare const htmx: {
  ajax(verb: string, path: string, context: { target: string; swap: string; values: Record<string, string> }): Promise<void>;
};

const EDIT = "/dashboard/edit";
const CARD = "#dash-grid > [data-widget]";

interface Drag {
  readonly widget: string;
  /** move a widget on the page, or add one from the panel */
  readonly kind: "move" | "add";
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  /** what shows in the grid where it would land: the widget itself, or a placeholder */
  readonly marker: HTMLElement;
  /** where the widget was, to put it back when nothing changes */
  readonly home: { readonly index: number; readonly next: Element | null };
  readonly title: string;
  started: boolean;
  label?: HTMLElement;
  /** a widget over the remove target (the floating button): dropping removes it */
  overRemove: boolean;
}

let drag: Drag | undefined;

const grid = () => document.getElementById("dash-grid");

/** the widgets in the grid, in order, with the placeholder of a new one */
const slots = (g: HTMLElement) => Array.from(g.querySelectorAll<HTMLElement>(":scope > [data-widget], :scope > .dash-placeholder"));

/**
 * Place every widget at its cell again, after the order changed: the same rule as the server's
 * (positions.ts), so the grid shows what will be stored. The grey cells follow: one row more
 * than the widgets take.
 */
const relayout = (g: HTMLElement) => {
  const items = slots(g);
  const positions = positionsOf(items.map((el) => Number(el.style.getPropertyValue("--span")) || COLUMNS));
  items.forEach((el, i) => {
    el.style.setProperty("--row", String(positions[i]!.row));
    el.style.setProperty("--column", String(positions[i]!.column));
  });
  const rows = rowCount(positions) + 1;
  g.querySelector<HTMLElement>("[data-dropzone]")?.style.setProperty("--row", String(rows));
  const cells = g.querySelectorAll(".dash-cell");
  for (let i = cells.length; i < rows * COLUMNS; i++) {
    const cell = document.createElement("div");
    cell.className = "dash-cell";
    cell.setAttribute("aria-hidden", "true");
    cell.style.gridRow = String(Math.floor(i / COLUMNS) + 1);
    cell.style.gridColumn = String((i % COLUMNS) + 1);
    g.insertBefore(cell, g.querySelector(":scope > :not(.dash-cell)"));
  }
  for (let i = cells.length - 1; i >= rows * COLUMNS; i--) cells[i]!.remove();
};

/** the cell (row, column) a grey cell stands for */
const cellOf = (el: HTMLElement) => ({ row: Number(el.style.gridRow) || 0, column: Number(el.style.gridColumn) || 0 });

const post = (action: string, values: Record<string, string>) => {
  const q = document.querySelector<HTMLInputElement>("#dash-search")?.value ?? "";
  void htmx.ajax("POST", `${EDIT}/${action}`, { target: "#dash-workspace", swap: "outerHTML", values: { ...values, q } });
};

document.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || drag) return;
  const target = event.target as Element;
  const g = grid();
  if (!g) return;

  const handle = target.closest(".widget__handle");
  const card = handle?.closest<HTMLElement>(CARD);
  const item = target.closest<HTMLElement>("[data-catalog-widget]");
  const base = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, started: false, overRemove: false };

  if (card?.dataset["widget"]) {
    drag = {
      ...base,
      widget: card.dataset["widget"],
      kind: "move",
      marker: card,
      home: { index: slots(g).indexOf(card), next: card.nextElementSibling },
      // the title's text only, not its info button
      title: card.querySelector(".widget__title > span[id]")?.textContent ?? "",
    };
  } else if (item?.dataset["catalogWidget"] && !target.closest("button, a, input")) {
    const placeholder = document.createElement("div");
    placeholder.className = "dash-placeholder";
    placeholder.setAttribute("aria-hidden", "true");
    placeholder.style.setProperty("--span", item.dataset["size"] ?? "4");
    drag = {
      ...base,
      widget: item.dataset["catalogWidget"],
      kind: "add",
      marker: placeholder,
      home: { index: -1, next: null },
      title: item.querySelector(".dash-catalog-item__title")?.textContent ?? "",
    };
  } else {
    return;
  }
  event.preventDefault();
  (target as HTMLElement).setPointerCapture?.(event.pointerId);
});

/** put the marker where the pointer says: before or after the widget under it, or at the end */
const place = (d: Drag, g: HTMLElement, x: number, y: number) => {
  const under = document.elementsFromPoint(x, y);
  d.overRemove = d.kind === "move" && under.some((el) => el.closest("[data-remove-target]"));
  document.querySelector("[data-remove-target]")?.classList.toggle("is-drop-target", d.overRemove);
  d.marker.classList.toggle("is-removing", d.overRemove);
  if (d.overRemove) return;

  const overGrid = under.some((el) => el === g || g.contains(el));
  if (!overGrid) {
    // a new widget outside the grid is not dropped anywhere
    if (d.kind === "add" && d.marker.isConnected) {
      d.marker.remove();
      relayout(g);
    }
    return;
  }
  const zone = g.querySelector("[data-dropzone]");
  const target = under.map((el) => el.closest<HTMLElement>(CARD)).find((el) => el && el !== d.marker);
  const cell = under.find((el): el is HTMLElement => el instanceof HTMLElement && el.matches(".dash-cell"));
  let next: Element | null | undefined;
  if (target) {
    // over a widget: before or after it
    const rect = target.getBoundingClientRect();
    next = x < rect.left + rect.width / 2 ? target : target.nextElementSibling;
  } else if (cell) {
    // over free space: before the first widget that comes after this cell in reading order
    const { row, column } = cellOf(cell);
    const after = slots(g).find((el) => {
      if (el === d.marker) return false;
      const r = Number(el.style.getPropertyValue("--row"));
      const c = Number(el.style.getPropertyValue("--column"));
      return r > row || (r === row && c > column);
    });
    next = after ?? zone;
  } else if (under.some((el) => el.closest("[data-dropzone]")) || !d.marker.isConnected) {
    next = zone;
  }
  if (next !== undefined && (d.marker.nextElementSibling !== next || !d.marker.isConnected)) {
    g.insertBefore(d.marker, next);
    relayout(g);
  }
};

document.addEventListener("pointermove", (event) => {
  const d = drag;
  const g = grid();
  if (!d || !g || event.pointerId !== d.pointerId) return;
  if (!d.started) {
    if (Math.hypot(event.clientX - d.startX, event.clientY - d.startY) < 5) return; // a click, not a drag
    d.started = true;
    document.body.classList.add("is-dragging-widget");
    // a widget on the grid can be dropped on the remove target; a new one needs the whole grid
    if (d.kind === "move") document.body.classList.add("is-moving-widget");
    else document.getElementById("dash-drawer")?.hidePopover();
    if (d.kind === "move") d.marker.classList.add("is-dragging");
    d.label = document.createElement("div");
    d.label.className = "dash-drag-label";
    d.label.setAttribute("aria-hidden", "true");
    d.label.textContent = d.title;
    // inside the page, where the dashboard's colours are defined
    (document.querySelector(".dash") ?? document.body).append(d.label);
  }
  d.label!.style.left = `${event.clientX}px`;
  d.label!.style.top = `${event.clientY}px`;
  place(d, g, event.clientX, event.clientY);
});

/** end the drag; `commit`: post what the drop changed, else put everything back */
const end = (commit: boolean) => {
  const d = drag;
  const g = grid();
  drag = undefined;
  if (!d) return;
  d.label?.remove();
  document.body.classList.remove("is-dragging-widget", "is-moving-widget");
  document.querySelector("[data-remove-target]")?.classList.remove("is-drop-target");
  d.marker.classList.remove("is-dragging", "is-removing");
  if (!d.started || !g) return;

  const index = d.marker.isConnected ? slots(g).indexOf(d.marker) : -1;
  if (commit && d.kind === "move" && d.overRemove) {
    post("remove", { widget: d.widget });
  } else if (commit && d.kind === "move" && index !== d.home.index) {
    post("move", { widget: d.widget, index: String(index) });
  } else if (commit && d.kind === "add" && index !== -1) {
    post("add", { widget: d.widget, index: String(index) });
  } else {
    if (d.kind === "move") g.insertBefore(d.marker, d.home.next);
    else d.marker.remove();
    relayout(g);
  }
};

document.addEventListener("pointerup", (event) => {
  if (drag?.pointerId === event.pointerId) end(true);
});

document.addEventListener("pointercancel", (event) => {
  if (drag?.pointerId === event.pointerId) end(false);
});

document.addEventListener("keydown", (event) => {
  if (drag && event.key === "Escape") {
    event.preventDefault();
    end(false);
  }
});
