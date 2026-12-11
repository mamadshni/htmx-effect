/** where v3 lives: the dashboard, its editor and the widget routes */
export const BASE = "/dashboard-v3" as const;
export const EDIT = `${BASE}/edit` as const;
/** each widget's route: `${WIDGETS}/<name>` */
export const WIDGETS = `${BASE}/widgets` as const;
