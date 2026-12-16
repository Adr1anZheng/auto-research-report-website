let directory: Promise<typeof import("./TopicDirectoryRoute")> | undefined;

export function loadTopicDirectory() {
  return directory ??= import("./TopicDirectoryRoute");
}

// Only preload on navigation intent, not during the homepage critical path.
export function preloadTopicDirectory() {
  void loadTopicDirectory().catch(() => { /* The directory boundary offers a full reload. */ });
}
