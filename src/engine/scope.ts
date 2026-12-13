/** Tag of the picker's own UI host, which must never count as part of the page. */
export const PICKER_TAG = 'LOCATOR-PICKER-ROOT';

export type Root = Document | ShadowRoot;

export interface Scope {
  /** Document or shadow root that directly contains the element. */
  root: Root;
  /** Shadow hosts from the outermost to the innermost. Empty for light DOM. */
  hosts: Element[];
  /** True if any shadow root on the way is closed. */
  closed: boolean;
}

export function isShadowRoot(node: Node): node is ShadowRoot {
  return node.nodeType === 11 && 'host' in node;
}

export function scopeOf(el: Element): Scope {
  const hosts: Element[] = [];
  let closed = false;
  let root = el.getRootNode();
  const first = root;
  while (isShadowRoot(root)) {
    hosts.unshift(root.host);
    if (root.mode === 'closed') closed = true;
    root = root.host.getRootNode();
  }
  return { root: (isShadowRoot(first) ? first : el.ownerDocument) as Root, hosts, closed };
}

/** Shadow root of an element, open or closed. chrome.dom can open closed roots in content scripts. */
export function shadowOf(el: Element): ShadowRoot | null {
  if (el.shadowRoot) return el.shadowRoot;
  try {
    const dom = (globalThis as unknown as { chrome?: { dom?: { openOrClosedShadowRoot?: (e: Element) => ShadowRoot | null } } }).chrome?.dom;
    return dom?.openOrClosedShadowRoot?.(el) ?? null;
  } catch {
    return null;
  }
}

/** Every element in the document, including open shadow roots (the ones Playwright pierces). */
export function deepElements(doc: Document): Element[] {
  const out: Element[] = [];
  const walk = (root: ParentNode) => {
    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (el.tagName === PICKER_TAG) continue;
      out.push(el);
      if (el.shadowRoot && el.shadowRoot.mode === 'open') walk(el.shadowRoot);
    }
  };
  if (doc.body) walk(doc.body);
  return out;
}

/** The deepest element under a point, going through open and closed shadow roots. */
export function deepElementFromPoint(doc: Document, x: number, y: number): Element | null {
  let el = doc.elementFromPoint(x, y);
  while (el) {
    if (el.tagName === PICKER_TAG) return el;
    const sr = shadowOf(el);
    if (!sr) break;
    const inner = sr.elementFromPoint(x, y);
    if (!inner || inner === el) break;
    el = inner;
  }
  return el;
}
