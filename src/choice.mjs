export function choose(text, allowed, fallback) {
  const word = typeof text === 'string' ? text.trim().toUpperCase() : '';
  if (allowed.includes(word)) {
    return { choice: word, accepted: true };
  }
  return { choice: fallback, accepted: false };
}

export function brief(text) {
  return text.replaceAll(/\s+/g, ' ').trim().slice(0, 140);
}
