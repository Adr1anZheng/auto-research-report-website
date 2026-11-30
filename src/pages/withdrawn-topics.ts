// Withdrawn topics retain their source material but have no public reading entry.
export function isWithdrawnTopic(topicId: string | undefined) {
  return topicId === "kv-cache";
}

export function isWithdrawnTopicLink(href: string) {
  return isWithdrawnTopic(href.match(/^\/topics\/([^/?#]+)/)?.[1]);
}
