import { looksDynamic } from './dom';
import type { Locator } from './types';

/** One sentence on why a locator is a good pick, shown under the best one. */
export function whyBest(loc: Locator): string {
  const v = loc.value;
  switch (loc.strategy) {
    case 'testId': return 'Uses a test id, which developers add for automation, so it rarely changes.';
    case 'id': return 'Uses the element id. Ids are unique on a page and seldom change.';
    case 'name': return 'Uses the name attribute, which forms keep stable because the server reads it.';
    case 'role': return 'Finds the element the way a user does, by its role and visible name. It survives layout and class changes.';
    case 'label': return 'Uses the visible label of the field. It survives layout and class changes.';
    case 'placeholder': return 'Uses the hint text inside the field. It changes only when the wording changes.';
    case 'altText': return 'Uses the image description, which is stable and good for accessibility.';
    case 'title': return 'Uses the title tooltip text.';
    case 'text': return 'Uses the visible text. It breaks if the wording changes or the page is translated.';
    case 'linkText': case 'partialLinkText': return 'Uses the link text. It breaks if the wording changes or the page is translated.';
    case 'className': return 'Uses a class name. Classes are for styling and can change in a redesign.';
    case 'tagName': return 'Uses only the tag name, which is unique here by chance.';
    case 'css':
      if (v.startsWith('#')) return 'Uses the element id. Ids are unique on a page and seldom change.';
      if (/^\[data-/.test(v) || /\[data-[\w-]+=/.test(v)) return 'Uses a data attribute, which developers often add for testing.';
      if (/nth-of-type|nth-child/.test(v)) return 'Uses the position on the page. It breaks if elements are added or moved.';
      return 'Uses attributes of the element itself, not its position.';
    case 'xpath':
      if (/^\/html|^\/body/.test(v)) return 'Absolute path from the top of the page. It breaks on almost any layout change.';
      if (/@id=|@data-|@name=/.test(v)) return 'Uses a stable attribute of the element.';
      if (/label/.test(v)) return 'Finds the field through its visible label.';
      if (/normalize-space|text\(\)/.test(v)) return 'Uses the visible text. It breaks if the wording changes or the page is translated.';
      return 'Unique on this page.';
  }
  return 'Unique on this page.';
}

/** Warnings about a locator the user typed, even when it works today. */
export function lintLocator(input: string): string[] {
  const tips: string[] = [];
  const s = input;
  if (/["'`]\s*\/(html|body)\b|^\s*\/(html|body)\b/.test(s)) {
    tips.push('Absolute XPath from /html breaks on almost any layout change. Start from a nearby element with an id or a label instead.');
  }
  if (/\]\s*\[\s*\d+\s*\]|\/[a-z*]+\[\d+\]|nth-child|nth-of-type|\.nth\(|\.first\(|\.last\(/i.test(s)) {
    tips.push('This depends on position (an index, nth, first or last). It breaks if elements are added, removed or reordered.');
  }
  if (/text\(\)\s*=/.test(s)) {
    tips.push("text()='...' fails when the text has extra spaces or child tags. normalize-space()='...' is safer.");
  }
  const values = Array.from(s.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)).map((m) => m[2]);
  const pieces = values.flatMap((v) => v.split(/[^\w:-]+/)).filter(Boolean);
  if (pieces.some((p) => looksDynamic(p))) {
    tips.push('Part of this looks generated (long numbers, hashes or CSS-in-JS classes). Such values often change on every build or page load.');
  }
  const classChain = s.match(/(\.[A-Za-z_][\w-]*){4,}/);
  if (classChain) tips.push('A long chain of classes breaks when the styling changes. One meaningful class or an attribute is enough.');
  if (/\/\/\*\[/.test(s) || /^\s*\*\s*$/.test(s)) tips.push('Matching any tag (*) is slow on big pages and can match more than you expect. Name the tag.');
  if (/By\.(className|CLASS_NAME)/.test(s) && /\s/.test(values[0] ?? '')) tips.push('By.className accepts one class. Use By.cssSelector for several.');
  return tips;
}
