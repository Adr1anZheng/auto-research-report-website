let reader: Promise<typeof import("./DailyReportReader")> | undefined;

// A failed stylesheet must reach the same error boundary even after preloading.
export function loadDaily() {
  return reader ??= import("./DailyReportReader");
}

export function preloadDaily() {
  void loadDaily().catch(() => { /* The route offers a reload on failure. */ });
}
