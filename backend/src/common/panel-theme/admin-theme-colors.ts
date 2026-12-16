// Restricted CSS colour grammar, shared by panel schema and colour math.
export function panelColorValid(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 100) return false;
  if (/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(v)) return true;
  const match = /^(oklch|hsl|hsla|rgb|rgba)\(([\d.\s,%/\-]+)\)$/.exec(v);
  if (!match) return false;
  const slash = match[2].split('/');
  if (slash.length > 2) return false;
  const components = slash[0].replaceAll(',', ' ').trim().split(/\s+/);
  let alpha: string | undefined = slash[1]?.trim();
  if (components.length === 4 && !alpha && match[1] !== 'oklch') alpha = components.pop();
  const number = (s: string) => /^-?(?:\d+(?:\.\d*)?|\.\d+)%?$/.test(s) ? Number.parseFloat(s) : NaN;
  if (components.length !== 3 || components.some(s => !Number.isFinite(number(s)))) return false;
  if (alpha !== undefined && (!Number.isFinite(number(alpha)) || number(alpha) < 0 || number(alpha) > (alpha.endsWith('%') ? 100 : 1))) return false;
  const [a, b, c] = components.map(number);
  if (match[1] === 'oklch') return a >= 0 && a <= (components[0].endsWith('%') ? 100 : 1) && b >= 0 && b <= .5 && Math.abs(c) <= 3600 && !components[1].endsWith('%') && !components[2].endsWith('%');
  if (match[1].startsWith('hsl')) return Math.abs(a) <= 3600 && !components[0].endsWith('%') && b >= 0 && b <= 100 && components[1].endsWith('%') && c >= 0 && c <= 100 && components[2].endsWith('%');
  return components.every(s => number(s) >= 0 && number(s) <= (s.endsWith('%') ? 100 : 255));
}
