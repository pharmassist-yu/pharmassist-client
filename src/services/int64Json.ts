// Preserve integer tokens before JSON.parse can round them. Only profile requests opt in.
// String keys stay untouched; value strings are tagged so server text cannot be confused
// with an integer token (including strings containing escaped quotes or digits).
const TOKEN = /"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
export const MAX_INT64 = BigInt('9223372036854775807');

export function parseInt64Json(raw: string): unknown {
  // Validate original JSON first; rewriting must not accidentally accept invalid syntax.
  JSON.parse(raw);
  const rewritten = raw.replace(TOKEN, (token: string, offset: number) => {
    if (token.startsWith('"')) {
      if (/^\s*:/.test(raw.slice(offset + token.length))) return token;
      return '"s' + token.slice(1);
    }
    if (/^-?\d+$/.test(token) && !Number.isSafeInteger(Number(token))) {
      if (token.replace('-', '').length > 19) throw new Error('Integer outside int64 range.');
      return '"i' + token + '"';
    }
    return token;
  });
  return JSON.parse(rewritten, (_key, value: unknown) => {
    if (typeof value !== 'string') return value;
    return value.startsWith('i') ? BigInt(value.slice(1)) : value.slice(1);
  });
}

// Profile writes are flat objects of scalar values. Emit bigint as an unquoted JSON
// integer, never as a rounded number or a string (the OpenAPI contract requires integer).
export function stringifyInt64Body(body: unknown): string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid profile body.');
  return '{' + Object.entries(body).map(([key, value]) => {
    if (typeof value === 'bigint') {
      if (value < BigInt(0) || value > MAX_INT64) throw new Error('Integer outside int64 range.');
      return JSON.stringify(key) + ':' + value.toString();
    }
    if (value !== null && !['number', 'string', 'boolean'].includes(typeof value)) throw new Error('Invalid profile scalar.');
    if (typeof value === 'number' && (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))) {
      throw new Error('Unsafe profile number.');
    }
    return JSON.stringify(key) + ':' + JSON.stringify(value);
  }).join(',') + '}';
}
