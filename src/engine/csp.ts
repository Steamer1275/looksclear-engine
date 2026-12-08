/**
 * Content-Security-Policy parsing for the weak-policy check (SEC-004).
 *
 * The header comes from the scanned site, so it is untrusted. Parsing is plain
 * splitting with no backtracking patterns: the work is linear in the header
 * length whatever the header contains.
 */

/**
 * Longest header value inspected. It matches the default limit Node and undici put
 * on a whole response-header block (`http.maxHeaderSize`), so no value the engine's
 * own HTTP client accepts is ever cut short.
 */
export const MAX_CSP_LENGTH = 16 * 1024;

export interface CspDirective {
  /** Directive name, lowercased, e.g. "script-src". */
  name: string;
  /** Source expressions in the order written, original case kept. */
  values: string[];
}

const ASCII_WHITESPACE = /[\t\n\f\r ]+/;

/** Directives whose sources decide whether a script may run. */
const SCRIPT_DIRECTIVES = new Set(["script-src", "script-src-elem", "script-src-attr"]);

/**
 * Splits a Content-Security-Policy header into directives. Several policies (separate
 * headers joined with commas) are flattened into one list. Only the first
 * `MAX_CSP_LENGTH` characters are read.
 */
export function parseCsp(header: string): CspDirective[] {
  const directives: CspDirective[] = [];
  for (const policy of header.slice(0, MAX_CSP_LENGTH).split(",")) {
    for (const directive of policy.split(";")) {
      const tokens = directive.split(ASCII_WHITESPACE).filter(Boolean);
      const name = tokens.shift();
      if (name) directives.push({ name: name.toLowerCase(), values: tokens });
    }
  }
  return directives;
}

/**
 * True when a script directive allows `'unsafe-eval'` and a script directive allows
 * `'unsafe-inline'`, and no nonce or `'strict-dynamic'` appears anywhere in the
 * policy. A nonce or `'strict-dynamic'` makes browsers ignore `'unsafe-inline'`.
 */
export function allowsUnsafeInlineAndEval(header: string): boolean {
  let unsafeEval = false;
  let unsafeInline = false;
  for (const { name, values } of parseCsp(header)) {
    const script = SCRIPT_DIRECTIVES.has(name);
    for (const value of values) {
      const source = value.toLowerCase();
      if (source.startsWith("'nonce-") || source === "'strict-dynamic'") return false;
      if (!script) continue;
      if (source === "'unsafe-eval'") unsafeEval = true;
      else if (source === "'unsafe-inline'") unsafeInline = true;
    }
  }
  return unsafeEval && unsafeInline;
}
