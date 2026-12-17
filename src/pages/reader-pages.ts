import { lazy, type ComponentType } from "react";

// Preload and render share one promise, including any stylesheet failure.
// A rejected import is surfaced by the route error boundary when mounted.
export function lazyReader<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  let pending: ReturnType<typeof load> | undefined;
  const once = () => pending ??= load();
  return Object.assign(lazy(once), {
    preload() { void once().catch(() => {}); },
  });
}

export const OverviewPage = lazyReader(() => import("../views/OverviewPage"));
export const ArchivePage = lazyReader(() => import("../views/ArchivePage"));
export const DailyReportReader = lazyReader(() => import("./DailyReportReader"));
export const TopicDirectoryRoute = lazyReader(() => import("./TopicDirectoryRoute"));
