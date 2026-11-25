/**
 * Tabs, as in the ARIA Authoring Practices (automatic activation): a [role="tablist"] of
 * [role="tab"] elements, each pointing at its [role="tabpanel"] with aria-controls. Click,
 * ←/→ (wrapping), Home and End select a tab: aria-selected, a roving tabindex (only the selected
 * tab is in the tab order) and `hidden` on the other panels. Keys and clicks are handled once
 * on the document, so tabs htmx swaps in later work too.
 *
 * A tab may be a link to the page showing its panel (`?view=…`), so it works without JavaScript;
 * a click then switches in place instead, and the address follows when the tab has `data-view`.
 * Clicks with a modifier key still open the link.
 */

const TAB = '[role="tablist"] > [role="tab"]';

const tabOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>(TAB) : null);

const tabsOf = (tab: HTMLElement) =>
  [...(tab.parentElement?.children ?? [])].filter(
    (el): el is HTMLElement => el instanceof HTMLElement && el.getAttribute("role") === "tab",
  );

const choose = (tab: HTMLElement, focus: boolean) => {
  for (const other of tabsOf(tab)) {
    const selected = other === tab;
    other.setAttribute("aria-selected", String(selected));
    if (selected) other.removeAttribute("tabindex");
    else other.setAttribute("tabindex", "-1");
    const panel = document.getElementById(other.getAttribute("aria-controls") ?? "");
    if (panel) panel.hidden = !selected;
  }
  if (focus) tab.focus();
  const view = tab.dataset.view;
  if (view) {
    const url = new URL(location.href);
    url.searchParams.set("view", view);
    history.replaceState(history.state, "", url);
  }
};

document.addEventListener("click", (event) => {
  const tab = tabOf(event.target);
  if (!tab || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  choose(tab, false);
});

document.addEventListener("keydown", (event) => {
  const tab = tabOf(event.target);
  if (!tab || event.target !== tab) return;
  const tabs = tabsOf(tab);
  const i = tabs.indexOf(tab);
  const n = tabs.length;
  const next: Record<string, number> = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 };
  const target = tabs[next[event.key] ?? -1];
  if (!target) return;
  event.preventDefault();
  choose(target, true);
});
