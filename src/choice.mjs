export function choose(text, allowed, fallback) {
  const word = text
    .trim()
    .toUpperCase()
    .match(/^[A-Z]+/)?.[0];
  if (allowed.includes(word)) {
    return { choice: word, accepted: true };
  }
  return { choice: fallback, accepted: false };
}

export function brief(text) {
  return text.replace(/\s+/g, ' ').trim().slice(0, 140);
}
