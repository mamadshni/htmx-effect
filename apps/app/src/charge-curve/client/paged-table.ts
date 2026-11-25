/**
 * <paged-table page-size="10" label="Seiten: Messwerte">: shows the rows of the table inside it
 * a page at a time, with a page navigation after it: previous, page numbers (the first, the last
 * and the ones around the current page, gaps as "…"), next. Without JavaScript every row shows.
 *
 * Rows added or removed later (e.g. appended by htmx) join the pages; the page shown stays. Rows
 * on other pages are `hidden`, not removed, so whatever reads the table (a chart with
 * `source`) still sees all of them.
 *
 * Screen readers: the navigation is a <nav> named by `label`; page buttons are "Seite 3", the
 * current one with aria-current="page"; previous/next stay focusable at the ends (aria-disabled,
 * not disabled, which would drop the focus). Turning the page is announced in a polite live
 * region ("Seite 2 von 5, Zeilen 11 bis 20"); rows arriving are not, they would interrupt.
 */

const DEFAULT_PAGE_SIZE = 10;
/** with more pages than this, the numbers in between collapse into "…" */
const MAX_NUMBERS = 7;

const chevron = (direction: "left" | "right") =>
  `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="${
    direction === "left" ? "M10 3 5 8l5 5" : "M6 3l5 5-5 5"
  }" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** the page numbers to show (0-based), null for a gap */
const numbers = (pages: number, page: number): ReadonlyArray<number | null> => {
  if (pages <= MAX_NUMBERS) return Array.from({ length: pages }, (_, i) => i);
  const from = Math.max(1, Math.min(page - 1, pages - 4));
  const to = Math.min(pages - 2, Math.max(page + 1, 3));
  const middle = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return [0, ...(from > 1 ? [null] : []), ...middle, ...(to < pages - 2 ? [null] : []), pages - 1];
};

class PagedTable extends HTMLElement {
  #page = 0;
  /** pages and page the navigation was built for: rebuilt only when they change */
  #built = "";
  #nav = document.createElement("nav");
  #status = document.createElement("p");
  #observer = new MutationObserver(() => this.#render());

  connectedCallback() {
    if (!this.#nav.isConnected) {
      this.#nav.className = "paged-table__nav";
      this.#nav.addEventListener("click", this.#onClick);
      this.#status.className = "visually-hidden";
      this.#status.setAttribute("aria-live", "polite");
      this.append(this.#nav, this.#status);
    }
    this.#nav.setAttribute("aria-label", this.getAttribute("label") ?? "Seiten");
    for (const body of this.querySelectorAll("tbody")) this.#observer.observe(body, { childList: true });
    this.#render();
  }

  disconnectedCallback() {
    this.#observer.disconnect();
  }

  get #pageSize() {
    const value = Number(this.getAttribute("page-size") ?? DEFAULT_PAGE_SIZE);
    if (Number.isInteger(value) && value > 0) return value;
    console.warn("<paged-table>: page-size must be a positive integer, got %o", this.getAttribute("page-size"));
    return DEFAULT_PAGE_SIZE;
  }

  get #rows() {
    return [...this.querySelectorAll<HTMLTableRowElement>("tbody > tr")];
  }

  /** show page `page` (0-based, clamped); `announce`: say so in the live region */
  #render(announce = false) {
    const rows = this.#rows;
    const size = this.#pageSize;
    const pages = Math.max(1, Math.ceil(rows.length / size));
    this.#page = Math.min(Math.max(0, this.#page), pages - 1);
    rows.forEach((row, i) => {
      row.hidden = Math.floor(i / size) !== this.#page;
    });
    this.#nav.hidden = pages <= 1;

    const built = `${pages}/${this.#page}`;
    if (built !== this.#built) {
      this.#built = built;
      this.#build(pages);
    }
    if (announce) {
      const first = this.#page * size + 1;
      const last = Math.min(rows.length, first + size - 1);
      this.#status.textContent = `Seite ${this.#page + 1} von ${pages}, Zeilen ${first} bis ${last}`;
    }
  }

  /** the buttons; the one that had focus gets it back (same data-page) */
  #build(pages: number) {
    const focused = this.#nav.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.page
      : undefined;
    const button = (page: string, label: string, content: string, state: "disabled" | "current" | null = null) =>
      `<button type="button" class="paged-table__button" data-page="${page}" aria-label="${label}"${
        state === "disabled" ? ' aria-disabled="true"' : state === "current" ? ' aria-current="page"' : ""
      }>${content}</button>`;
    const items = numbers(pages, this.#page).map((n) =>
      n === null
        ? '<span class="paged-table__gap" aria-hidden="true">…</span>'
        : button(String(n), `Seite ${n + 1}`, String(n + 1), n === this.#page ? "current" : null),
    );
    this.#nav.innerHTML = [
      button("previous", "Vorherige Seite", chevron("left"), this.#page === 0 ? "disabled" : null),
      ...items,
      button("next", "Nächste Seite", chevron("right"), this.#page === pages - 1 ? "disabled" : null),
    ].join("");
    if (focused !== undefined) this.#nav.querySelector<HTMLElement>(`[data-page="${focused}"]`)?.focus();
  }

  #onClick = (event: MouseEvent) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-page]") : null;
    if (!button || button.getAttribute("aria-disabled") === "true") return;
    const { page = "" } = button.dataset;
    const target = page === "previous" ? this.#page - 1 : page === "next" ? this.#page + 1 : Number(page);
    if (!Number.isInteger(target) || target === this.#page) return;
    this.#page = target;
    this.#render(true);
  };
}

if (!customElements.get("paged-table")) customElements.define("paged-table", PagedTable);
