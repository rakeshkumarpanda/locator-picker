/** Escape an identifier for CSS, like CSS.escape (which jsdom lacks). */
export function cssEscape(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    const code = value.charCodeAt(i);
    if (code === 0) { out += '�'; continue; }
    const isDigit = code >= 0x30 && code <= 0x39;
    if (
      (code >= 0x01 && code <= 0x1f) || code === 0x7f ||
      (i === 0 && isDigit) ||
      (i === 1 && isDigit && value[0] === '-')
    ) {
      out += '\\' + code.toString(16) + ' ';
      continue;
    }
    if (i === 0 && ch === '-' && value.length === 1) { out += '\\-'; continue; }
    if (code >= 0x80 || ch === '-' || ch === '_' || isDigit ||
        (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) {
      out += ch;
      continue;
    }
    out += '\\' + ch;
  }
  return out;
}

/** Quote a value for a CSS attribute selector. Single quotes read better inside Java and Python strings. */
export function cssString(value: string): string {
  const body = value.replace(/\\/g, '\\\\').replace(/\n/g, '\\a ');
  if (!value.includes("'")) return `'${body}'`;
  return '"' + body.replace(/"/g, '\\"') + '"';
}

/** Quote a value as an XPath string literal, using concat() when needed. */
export function xpathLiteral(value: string): string {
  if (!value.includes("'")) return `'${value}'`;
  if (!value.includes('"')) return `"${value}"`;
  const parts = value.split("'").map((p) => `'${p}'`);
  return `concat(${parts.join(`, "'", `)})`;
}

/** Drop a trailing required marker or colon from a label: "First name *" -> "First name". */
export function cleanName(text: string): string {
  return text.replace(/[\s*:]+$/, '').trim();
}

export function normalizeText(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

export function countCss(root: Document | ShadowRoot | Element, selector: string): number {
  try {
    return root.querySelectorAll(selector).length;
  } catch {
    return 0;
  }
}

export function countXPath(root: Document, xpath: string): number {
  try {
    return root.evaluate(xpath, root, null, 7 /* ORDERED_NODE_SNAPSHOT_TYPE */, null).snapshotLength;
  } catch {
    return 0;
  }
}

/**
 * Heuristic for generated values that change between builds or page loads:
 * long digit runs, hashes, React useId (":r1:"), Ember ids, CSS-in-JS classes.
 */
export function looksDynamic(value: string): boolean {
  return (
    /\d{4,}/.test(value) ||
    /^[a-f0-9-]{16,}$/i.test(value) ||
    /^:.*:$/.test(value) ||
    /^(ember|ext-gen|yui_|ng-|react-select-\d)/i.test(value) ||
    /^(css|sc|jsx|emotion)-[a-z0-9]{4,}/i.test(value) ||
    /^_[a-zA-Z0-9]{5,}$/.test(value) ||
    /__[a-zA-Z0-9]{5,}$/.test(value)
  );
}

/** Attributes that test teams add on purpose. Playwright's getByTestId uses data-testid. */
export const TEST_ID_ATTRS = ['data-testid', 'data-test-id', 'data-test', 'data-qa', 'data-cy', 'data-automation-id'];
