// Compare only tokens from a small, fixed vocabulary. No code loader, no eval.
// A match selects an existing implementation, never a string supplied by a model.
const maxLength = 4096;
const fence = '```';
const fences = new Set([fence, fence + 'js', fence + 'javascript']);

function bodyOf(answer) {
  if (typeof answer !== 'string' || answer.length > maxLength) return null;
  const text = answer.trim();
  if (!text.startsWith(fence)) return text;
  const lines = text.split(/\r?\n/);
  if (!fences.has(lines.shift().trim()) || lines.pop()?.trim() !== fence) return null;
  return lines.join('\n').trim();
}

function tokens(text) {
  if (!text || /[^\t\n\r\x20-\x7e]/.test(text)) return null;
  if (/\b(?:return|throw)[\t ]*[\r\n]/.test(text)) return null;
  // Whitespace may separate tokens but may not join keywords, change a quoted
  // value or turn a return statement into an empty return on a new line.
  const pattern =
    /\s+|[A-Za-z]+|[0-9]+|===|!==|&&|'(?:wall|elapsed|Unsupported intent)'|"(?:wall|elapsed|Unsupported intent)"|[{}(),.;:*]/gy;
  const found = [];
  while (pattern.lastIndex < text.length) {
    const match = pattern.exec(text);
    if (!match) return null;
    if (match[0].trim()) found.push(match[0].replaceAll('"', "'"));
  }
  return found.join(' ');
}

const expressions = new Set(
  ['7 * weeks', 'weeks * 7'].map((product) => tokens('start.add({days:' + product + '})'))
);
export function matchProposal(answer, reviewed) {
  const body = bodyOf(answer);
  if (!body) return null;
  const exact = tokens(reviewed);
  if (exact && tokens(body) === exact) return 'module';
  const expression = body.endsWith(';') ? body.slice(0, -1) : body;
  if (expressions.has(tokens(expression))) return 'wall-expression';
  return null;
}
