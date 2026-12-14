"use strict";
(() => {
  // src/engine/dom.ts
  function cssEscape(value) {
    let out = "";
    for (let i = 0; i < value.length; i++) {
      const ch = value[i];
      const code = value.charCodeAt(i);
      if (code === 0) {
        out += "\uFFFD";
        continue;
      }
      const isDigit = code >= 48 && code <= 57;
      if (code >= 1 && code <= 31 || code === 127 || i === 0 && isDigit || i === 1 && isDigit && value[0] === "-") {
        out += "\\" + code.toString(16) + " ";
        continue;
      }
      if (i === 0 && ch === "-" && value.length === 1) {
        out += "\\-";
        continue;
      }
      if (code >= 128 || ch === "-" || ch === "_" || isDigit || code >= 65 && code <= 90 || code >= 97 && code <= 122) {
        out += ch;
        continue;
      }
      out += "\\" + ch;
    }
    return out;
  }
  function cssString(value) {
    const body = value.replace(/\\/g, "\\\\").replace(/\n/g, "\\a ");
    if (!value.includes("'")) return `'${body}'`;
    return '"' + body.replace(/"/g, '\\"') + '"';
  }
  function xpathLiteral(value) {
    if (!value.includes("'")) return `'${value}'`;
    if (!value.includes('"')) return `"${value}"`;
    const parts = value.split("'").map((p) => `'${p}'`);
    return `concat(${parts.join(`, "'", `)})`;
  }
  function cleanName(text2) {
    return text2.replace(/[\s*:]+$/, "").trim();
  }
  function normalizeText(text2) {
    return (text2 ?? "").replace(/\s+/g, " ").trim();
  }
  function countCss(root, selector) {
    try {
      return root.querySelectorAll(selector).length;
    } catch {
      return 0;
    }
  }
  function countXPath(root, xpath) {
    try {
      return root.evaluate(xpath, root, null, 7, null).snapshotLength;
    } catch {
      return 0;
    }
  }
  function looksDynamic(value) {
    return /\d{4,}/.test(value) || /^[a-f0-9-]{16,}$/i.test(value) || /^:.*:$/.test(value) || /^(ember|ext-gen|yui_|ng-|react-select-\d)/i.test(value) || /^(css|sc|jsx|emotion)-[a-z0-9]{4,}/i.test(value) || /^_[a-zA-Z0-9]{5,}$/.test(value) || /__[a-zA-Z0-9]{5,}$/.test(value);
  }
  var TEST_ID_ATTRS = ["data-testid", "data-test-id", "data-test", "data-qa", "data-cy", "data-automation-id"];

  // src/engine/aria.ts
  function getRole(el) {
    const explicit = el.getAttribute("role")?.trim().split(/\s+/)[0];
    if (explicit) return explicit;
    const tag = el.tagName.toLowerCase();
    switch (tag) {
      case "a":
      case "area":
        return el.hasAttribute("href") ? "link" : null;
      case "button":
        return "button";
      case "input": {
        const type = (el.getAttribute("type") || "text").toLowerCase();
        if (["button", "submit", "reset", "image"].includes(type)) return "button";
        if (type === "checkbox") return "checkbox";
        if (type === "radio") return "radio";
        if (type === "range") return "slider";
        if (type === "number") return "spinbutton";
        if (type === "search") return el.hasAttribute("list") ? "combobox" : "searchbox";
        if (type === "hidden" || type === "file" || type === "color" || type === "password") return null;
        if (["email", "tel", "text", "url", ""].includes(type)) return el.hasAttribute("list") ? "combobox" : "textbox";
        return "textbox";
      }
      case "textarea":
        return "textbox";
      case "select":
        return el.hasAttribute("multiple") || Number(el.getAttribute("size")) > 1 ? "listbox" : "combobox";
      case "option":
        return "option";
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6":
        return "heading";
      case "img":
        return el.getAttribute("alt") === "" ? "presentation" : "img";
      case "ul":
      case "ol":
      case "menu":
        return "list";
      case "li":
        return "listitem";
      case "nav":
        return "navigation";
      case "main":
        return "main";
      case "header":
        return "banner";
      case "footer":
        return "contentinfo";
      case "aside":
        return "complementary";
      case "article":
        return "article";
      case "dialog":
        return "dialog";
      case "table":
        return "table";
      case "tr":
        return "row";
      case "td":
        return "cell";
      case "th":
        return "columnheader";
      case "progress":
        return "progressbar";
      case "form":
        return hasLabelAttr(el) ? "form" : null;
      case "section":
        return hasLabelAttr(el) ? "region" : null;
      default:
        return null;
    }
  }
  function hasLabelAttr(el) {
    return Boolean(el.getAttribute("aria-label")?.trim() || el.getAttribute("aria-labelledby")?.trim() || el.getAttribute("title")?.trim());
  }
  var NAME_FROM_CONTENT = /* @__PURE__ */ new Set([
    "button",
    "link",
    "heading",
    "cell",
    "columnheader",
    "rowheader",
    "checkbox",
    "radio",
    "menuitem",
    "menuitemcheckbox",
    "menuitemradio",
    "option",
    "tab",
    "treeitem",
    "switch",
    "tooltip"
  ]);
  function getLabelText(el) {
    const doc = el.ownerDocument;
    const parts = [];
    const id = el.getAttribute("id");
    if (id) {
      doc.querySelectorAll("label").forEach((label) => {
        if (label.getAttribute("for") === id) parts.push(normalizeText(label.textContent));
      });
    }
    const wrapping = el.closest("label");
    if (wrapping) parts.push(normalizeText(wrapping.textContent));
    return normalizeText(parts.join(" "));
  }
  function getAccessibleName(el) {
    const doc = el.ownerDocument;
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      const text2 = labelledBy.split(/\s+/).map((id) => normalizeText(doc.getElementById(id)?.textContent)).filter(Boolean).join(" ");
      if (text2) return text2;
    }
    const ariaLabel = normalizeText(el.getAttribute("aria-label"));
    if (ariaLabel) return ariaLabel;
    const tag = el.tagName.toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") {
      const type = (el.getAttribute("type") || "").toLowerCase();
      if (tag === "input" && ["button", "submit", "reset"].includes(type)) {
        const value = normalizeText(el.getAttribute("value"));
        if (value) return value;
        return type === "submit" ? "Submit" : type === "reset" ? "Reset" : "";
      }
      if (tag === "input" && type === "image") {
        return normalizeText(el.getAttribute("alt")) || normalizeText(el.getAttribute("value"));
      }
      const label = getLabelText(el);
      if (label) return label;
      return normalizeText(el.getAttribute("title")) || normalizeText(el.getAttribute("placeholder"));
    }
    if (tag === "img" || tag === "area") {
      const alt = normalizeText(el.getAttribute("alt"));
      if (alt) return alt;
    }
    const role = getRole(el);
    if (role && NAME_FROM_CONTENT.has(role)) {
      const text2 = normalizeText(el.innerText ?? el.textContent);
      if (text2) return text2;
    }
    return normalizeText(el.getAttribute("title"));
  }

  // src/engine/scope.ts
  var PICKER_TAG = "LOCATOR-PICKER-ROOT";
  function isShadowRoot(node) {
    return node.nodeType === 11 && "host" in node;
  }
  function scopeOf(el) {
    const hosts = [];
    let closed = false;
    let root = el.getRootNode();
    const first = root;
    while (isShadowRoot(root)) {
      hosts.unshift(root.host);
      if (root.mode === "closed") closed = true;
      root = root.host.getRootNode();
    }
    return { root: isShadowRoot(first) ? first : el.ownerDocument, hosts, closed };
  }
  function shadowOf(el) {
    if (el.shadowRoot) return el.shadowRoot;
    try {
      const dom = globalThis.chrome?.dom;
      return dom?.openOrClosedShadowRoot?.(el) ?? null;
    } catch {
      return null;
    }
  }
  function deepElements(doc) {
    const out = [];
    const walk = (root) => {
      for (const el of Array.from(root.querySelectorAll("*"))) {
        if (el.tagName === PICKER_TAG) continue;
        out.push(el);
        if (el.shadowRoot && el.shadowRoot.mode === "open") walk(el.shadowRoot);
      }
    };
    if (doc.body) walk(doc.body);
    return out;
  }
  function deepElementFromPoint(doc, x, y) {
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

  // src/engine/generate.ts
  var MAX_TEXT = 60;
  var SKIP_TEXT_TAGS = /* @__PURE__ */ new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "TITLE"]);
  var SCORE = {
    testId: 100,
    id: 95,
    role: 92,
    label: 90,
    name: 86,
    placeholder: 84,
    linkText: 80,
    altText: 80,
    text: 76,
    title: 70,
    cssAttr: 72,
    xpathAttr: 72,
    xpathLabel: 74,
    xpathAncestorText: 68,
    xpathText: 66,
    xpathContains: 60,
    xpathSibling: 56,
    xpathStartsWith: 55,
    className: 50,
    partialLinkText: 50,
    xpathRelative: 40,
    cssPath: 35,
    tagName: 5,
    xpathAbsolute: 8
  };
  function generateLocators(el) {
    const doc = el.ownerDocument;
    const scope = scopeOf(el);
    const root = scope.root;
    const inShadow = scope.hosts.length > 0;
    const hosts = inShadow ? scope.hosts.map((h2) => bestCss(h2, scopeOf(h2).root)) : void 0;
    const ctx = new Context(doc);
    const css = bestCss(el, root);
    const notes = [];
    let selenium;
    let playwright;
    if (inShadow) {
      notes.push("This element is inside shadow DOM. XPath cannot reach it, so the locators go through the shadow host.");
      if (scope.closed) notes.push("The shadow root is closed. Selenium and Playwright cannot reach elements in closed shadow roots without a workaround.");
      selenium = seleniumLocators(el, root, css, []).filter((l) => l.strategy !== "xpath");
      playwright = playwrightLocators(el, doc, root, ctx, css, [], scope.closed);
    } else {
      const xpaths = xpathVariants(el, doc);
      selenium = seleniumLocators(el, root, css, xpaths);
      playwright = playwrightLocators(el, doc, root, ctx, css, xpaths, false);
    }
    const withHosts = (list) => hosts ? list.map((l) => ({ ...l, hosts })) : list;
    return {
      selenium: rank(withHosts(selenium)),
      playwright: rank(withHosts(playwright)),
      closedShadow: scope.closed,
      notes
    };
  }
  function rank(list) {
    return list.map((loc, i) => ({ loc, i })).sort((a, b) => Number(b.loc.count === 1) - Number(a.loc.count === 1) || b.loc.score - a.loc.score || a.i - b.i).map(({ loc }) => loc);
  }
  function tagOf(el) {
    return el.tagName.toLowerCase();
  }
  function stableClasses(el) {
    return Array.from(el.classList).filter((c) => c && !looksDynamic(c));
  }
  function attr(el, name) {
    const v = el.getAttribute(name);
    return v !== null && v.trim() !== "" ? v : null;
  }
  function testIdOf(el) {
    for (const a of TEST_ID_ATTRS) {
      const v = attr(el, a);
      if (v) return { attr: a, value: v };
    }
    return null;
  }
  function shortText(el) {
    const text2 = normalizeText(el.textContent);
    if (!text2 || text2.length > MAX_TEXT) return null;
    return text2;
  }
  function stablePrefix(value) {
    const m = value.match(/^([A-Za-z][A-Za-z_-]*[A-Za-z_-])(?=\d)/);
    return m && m[1].length >= 3 ? m[1] : null;
  }
  function isHidden(el) {
    const anyEl = el;
    for (let cur = el; cur; cur = cur.parentElement) {
      if (cur.getAttribute("aria-hidden") === "true") return true;
    }
    if (typeof anyEl.checkVisibility === "function") {
      return !anyEl.checkVisibility({ visibilityProperty: true });
    }
    for (let cur = el; cur; cur = cur.parentElement) {
      if (cur.hasAttribute("hidden")) return true;
      const style = cur.style;
      if (style && (style.display === "none" || style.visibility === "hidden")) return true;
    }
    return false;
  }
  var Context = class {
    constructor(doc) {
      this.doc = doc;
    }
    all = null;
    roles = /* @__PURE__ */ new Map();
    hidden = /* @__PURE__ */ new Map();
    elements() {
      if (!this.all) this.all = deepElements(this.doc);
      return this.all;
    }
    role(el) {
      if (!this.roles.has(el)) this.roles.set(el, getRole(el));
      return this.roles.get(el) ?? null;
    }
    isHidden(el) {
      if (!this.hidden.has(el)) this.hidden.set(el, isHidden(el));
      return this.hidden.get(el);
    }
  };
  var STATE_ATTRS = /* @__PURE__ */ new Set([
    "aria-hidden",
    "aria-expanded",
    "aria-selected",
    "aria-checked",
    "aria-pressed",
    "aria-busy",
    "aria-current",
    "aria-disabled",
    "aria-invalid",
    "aria-activedescendant",
    "aria-describedby",
    "aria-labelledby",
    "aria-controls",
    "aria-owns"
  ]);
  var MAIN_ATTRS = ["name", "aria-label", "placeholder", "title", "alt", "for", "value", "role"];
  function locatorAttrs(el) {
    const out = [];
    for (const a of MAIN_ATTRS) {
      const v = attr(el, a);
      if (v && v.length <= 60 && !looksDynamic(v)) out.push([a, v]);
    }
    for (const { name, value } of Array.from(el.attributes)) {
      if (!(name.startsWith("data-") || name.startsWith("aria-"))) continue;
      if (TEST_ID_ATTRS.includes(name) || MAIN_ATTRS.includes(name) || STATE_ATTRS.has(name)) continue;
      if (!value.trim() || value.length > 60 || looksDynamic(value)) continue;
      out.push([name, value]);
    }
    return out;
  }
  function simpleCssCandidates(el) {
    const tag = tagOf(el);
    const out = [];
    const id = attr(el, "id");
    if (id && !looksDynamic(id)) out.push(`#${cssEscape(id)}`);
    const tid = testIdOf(el);
    if (tid) out.push(`[${tid.attr}=${cssString(tid.value)}]`);
    for (const [a, v] of locatorAttrs(el)) out.push(`${tag}[${a}=${cssString(v)}]`);
    const type = attr(el, "type");
    const value = attr(el, "value");
    if (tag === "input" && type && value) out.push(`input[type=${cssString(type)}][value=${cssString(value)}]`);
    const href = attr(el, "href");
    if (href && href.length <= 80 && !href.startsWith("javascript:") && href !== "#") out.push(`${tag}[href=${cssString(href)}]`);
    const classes = stableClasses(el).map(cssEscape);
    for (const c of classes) out.push(`${tag}.${c}`);
    for (let i = 0; i < classes.length; i++) {
      for (let j = i + 1; j < classes.length; j++) out.push(`${tag}.${classes[i]}.${classes[j]}`);
    }
    if (id && looksDynamic(id)) {
      const prefix = stablePrefix(id);
      if (prefix) out.push(`${tag}[id^=${cssString(prefix)}]`);
    }
    if (tag === "input" && type) out.push(`input[type=${cssString(type)}]`);
    out.push(tag);
    return out;
  }
  function uniqueSimpleCss(el, root) {
    for (const sel of simpleCssCandidates(el)) {
      if (countCss(root, sel) === 1) return sel;
    }
    return null;
  }
  function nthCss(el) {
    const tag = tagOf(el);
    const parent = el.parentElement;
    if (!parent) return tag;
    const same = Array.from(parent.children).filter((c) => c.tagName === el.tagName);
    return same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(el) + 1})` : tag;
  }
  function bestCss(el, root) {
    const own = uniqueSimpleCss(el, root);
    if (own) return own;
    const parts = [nthCss(el)];
    let cur = el.parentElement;
    while (cur) {
      const anchor = uniqueSimpleCss(cur, root);
      if (anchor) {
        const sel2 = [anchor, ...parts].join(" > ");
        if (countCss(root, sel2) === 1) return sel2;
      }
      parts.unshift(nthCss(cur));
      const sel = parts.join(" > ");
      if (countCss(root, sel) === 1) return sel;
      cur = cur.parentElement;
    }
    return parts.join(" > ");
  }
  function cssLabel(sel) {
    if (sel.startsWith("#")) return "id";
    const m = /\[([\w-]+)[\^]?=/.exec(sel);
    if (m) return TEST_ID_ATTRS.includes(m[1]) ? "test id" : m[1];
    if (sel.includes(".")) return "class";
    return "tag";
  }
  function cssVariants(el, root) {
    const best2 = bestCss(el, root);
    const out = [{ label: "By.cssSelector", value: best2 }];
    for (const sel of simpleCssCandidates(el)) {
      if (out.length >= 4) break;
      if (sel === best2 || /^[a-z0-9]+$/.test(sel)) continue;
      if (countCss(root, sel) !== 1 || root.querySelector(sel) !== el) continue;
      out.push({ label: `By.cssSelector (${cssLabel(sel)})`, value: sel });
    }
    return out;
  }
  function isPositional(css) {
    return css.includes("nth-of-type") || /^[a-z0-9]+$/.test(css);
  }
  function xpathAttrCandidates(el) {
    const tag = tagOf(el);
    const out = [];
    const id = attr(el, "id");
    if (id && !looksDynamic(id)) out.push(`//${tag}[@id=${xpathLiteral(id)}]`);
    const tid = testIdOf(el);
    if (tid) out.push(`//${tag}[@${tid.attr}=${xpathLiteral(tid.value)}]`);
    for (const [a, v] of locatorAttrs(el)) out.push(`//${tag}[@${a}=${xpathLiteral(v)}]`);
    const type = attr(el, "type");
    const value = attr(el, "value");
    if (tag === "input" && type && value) out.push(`//input[@type=${xpathLiteral(type)} and @value=${xpathLiteral(value)}]`);
    const href = attr(el, "href");
    if (href && href.length <= 80 && !href.startsWith("javascript:") && href !== "#") out.push(`//${tag}[@href=${xpathLiteral(href)}]`);
    for (const c of stableClasses(el)) out.push(`//${tag}[contains(@class,${xpathLiteral(c)})]`);
    return out;
  }
  function xpathStep(el) {
    const tag = tagOf(el);
    const parent = el.parentElement;
    if (!parent) return tag;
    const same = Array.from(parent.children).filter((c) => c.tagName === el.tagName);
    return same.length > 1 ? `${tag}[${same.indexOf(el) + 1}]` : tag;
  }
  function absoluteXPath(el) {
    const steps = [];
    let cur = el;
    while (cur) {
      steps.unshift(xpathStep(cur));
      cur = cur.parentElement;
    }
    return "/" + steps.join("/");
  }
  function firstXPathHit(doc, xpath) {
    try {
      return doc.evaluate(xpath, doc, null, 9, null).singleNodeValue;
    } catch {
      return null;
    }
  }
  function uniqueAttrXPath(el, doc) {
    return xpathAttrCandidates(el).find((x) => countXPath(doc, x) === 1) ?? null;
  }
  function xpathVariants(el, doc) {
    const out = [];
    const tag = tagOf(el);
    const push = (label, kind, value) => {
      if (out.some((v) => v.value === value)) return;
      if (firstXPathHit(doc, value) !== el) return;
      out.push({ label, kind, value });
    };
    const attrUnique = uniqueAttrXPath(el, doc);
    if (attrUnique) push("XPath (attribute)", "xpathAttr", attrUnique);
    const text2 = shortText(el);
    let textUnique = false;
    if (text2) {
      const exact = `//${tag}[normalize-space()=${xpathLiteral(text2)}]`;
      push("XPath (text)", "xpathText", exact);
      textUnique = countXPath(doc, exact) === 1;
      const words2 = text2.split(" ");
      if (words2.length > 3) {
        push("XPath (contains text)", "xpathContains", `//${tag}[contains(normalize-space(),${xpathLiteral(words2.slice(0, 3).join(" "))})]`);
      }
    }
    let viaLabel = null;
    if (["input", "select", "textarea"].includes(tag)) {
      const labelTest = (t) => {
        const clean = cleanName(t);
        return clean === t ? `normalize-space()=${xpathLiteral(t)}` : `starts-with(normalize-space(),${xpathLiteral(clean)})`;
      };
      const wrap = el.closest("label");
      const wrapText = wrap ? normalizeText(wrap.textContent) : "";
      if (wrap && wrapText) {
        push("XPath (label)", "xpathLabel", `//label[${labelTest(wrapText)}]//${tag}`);
        viaLabel = wrap;
      }
      const id2 = attr(el, "id");
      if (id2 && !viaLabel) {
        const label = Array.from(doc.querySelectorAll("label")).find((l) => l.getAttribute("for") === id2);
        const lt = label ? normalizeText(label.textContent) : "";
        if (label && lt) {
          push("XPath (label)", "xpathLabel", `//label[${labelTest(lt)}]/following::${tag}[1]`);
          viaLabel = label;
        }
      }
    }
    const id = attr(el, "id");
    if (id && looksDynamic(id)) {
      const prefix = stablePrefix(id);
      if (prefix) push("XPath (starts-with)", "xpathStartsWith", `//${tag}[starts-with(@id,${xpathLiteral(prefix)})]`);
    }
    const prev = el.previousElementSibling;
    const prevText = prev ? shortText(prev) : null;
    if (prev && prevText && prev !== viaLabel) {
      push("XPath (sibling)", "xpathSibling", `//${tagOf(prev)}[normalize-space()=${xpathLiteral(prevText)}]/following-sibling::${tag}[1]`);
    }
    const haveUnique = () => out.some((v) => countXPath(doc, v.value) === 1);
    let cur = el.parentElement;
    const steps = [xpathStep(el)];
    while (cur && cur.tagName.toLowerCase() !== "html" && !haveUnique()) {
      const anchor = uniqueAttrXPath(cur, doc);
      if (anchor) {
        if (text2 && !textUnique) push("XPath (ancestor + text)", "xpathAncestorText", `${anchor}//${tag}[normalize-space()=${xpathLiteral(text2)}]`);
        if (!haveUnique()) push("XPath (relative)", "xpathRelative", `${anchor}/${steps.join("/")}`);
        break;
      }
      steps.unshift(xpathStep(cur));
      cur = cur.parentElement;
    }
    out.push({ label: "XPath (absolute)", kind: "xpathAbsolute", value: absoluteXPath(el) });
    return out;
  }
  function seleniumLocators(el, root, css, xpaths) {
    const out = [];
    const tag = tagOf(el);
    const add = (strategy, label, value, count, score) => out.push({ framework: "selenium", strategy, label, value, count, score });
    const id = attr(el, "id");
    if (id) add("id", "By.id", id, countCss(root, `[id=${cssString(id)}]`), looksDynamic(id) ? 20 : SCORE.id);
    const name = attr(el, "name");
    if (name) add("name", "By.name", name, countCss(root, `[name=${cssString(name)}]`), SCORE.name);
    if (tag === "a" && el.hasAttribute("href")) {
      const text2 = normalizeText(el.textContent);
      if (text2) {
        const links = Array.from(root.querySelectorAll("a[href]")).map((a) => normalizeText(a.textContent));
        add("linkText", "By.linkText", text2, links.filter((t) => t === text2).length, SCORE.linkText);
        const words2 = text2.split(" ");
        if (words2.length > 3) {
          const partial = words2.slice(0, 3).join(" ");
          add("partialLinkText", "By.partialLinkText", partial, links.filter((t) => t.includes(partial)).length, SCORE.partialLinkText);
        }
      }
    }
    const classes = stableClasses(el);
    if (classes.length) {
      const best2 = classes.map((c) => ({ c, n: countCss(root, `.${cssEscape(c)}`) })).sort((a, b) => a.n - b.n)[0];
      add("className", "By.className", best2.c, best2.n, SCORE.className);
    }
    let variants = cssVariants(el, root);
    const idUnique = id && !looksDynamic(id) && countCss(root, `[id=${cssString(id)}]`) === 1;
    if (idUnique && variants.length > 1) {
      variants = variants.filter((v) => v.value !== `#${cssEscape(id)}`);
      variants[0] = { ...variants[0], label: "By.cssSelector" };
    }
    for (const v of variants) add("css", v.label, v.value, countCss(root, v.value), cssScore(v.value));
    const doc = el.ownerDocument;
    for (const x of xpaths) add("xpath", x.label, x.value, countXPath(doc, x.value), SCORE[x.kind] ?? 40);
    add("tagName", "By.tagName", tag, countCss(root, tag), SCORE.tagName);
    return out;
  }
  function cssScore(css) {
    if (css.startsWith("#")) return SCORE.id - 2;
    if (css.startsWith("[data-")) return SCORE.testId - 2;
    return isPositional(css) ? SCORE.cssPath : SCORE.cssAttr;
  }
  var ci = (s) => s.toLowerCase();
  function pickExact(values, target) {
    const t = ci(target);
    const loose = values.filter((v) => ci(v).includes(t)).length;
    if (loose <= 1) return { exact: false, count: loose };
    const strict = values.filter((v) => v === target).length;
    return strict < loose ? { exact: true, count: strict } : { exact: false, count: loose };
  }
  function matchName(values, name) {
    const clean = cleanName(name);
    if (clean && clean !== name) {
      const c = ci(clean);
      const count = values.filter((v) => ci(v).includes(c)).length;
      if (count === 1) return { value: clean, exact: false, count };
    }
    return { value: name, ...pickExact(values, name) };
  }
  function playwrightLocators(el, doc, root, ctx, css, xpaths, closed) {
    const out = [];
    const add = (loc) => out.push({ framework: "playwright", ...loc });
    const all = ctx.elements();
    const tag = tagOf(el);
    if (!closed) {
      const testId = attr(el, "data-testid");
      if (testId) {
        add({
          strategy: "testId",
          label: "getByTestId",
          value: testId,
          score: SCORE.testId,
          count: all.filter((e) => e.getAttribute("data-testid") === testId).length
        });
      }
      const role = ctx.role(el);
      if (role && role !== "presentation" && role !== "none" && !ctx.isHidden(el)) {
        const name = getAccessibleName(el);
        const sameRole = all.filter((e) => ctx.role(e) === role && !ctx.isHidden(e));
        if (name) {
          const { value: shown, exact, count } = matchName(sameRole.map(getAccessibleName), name);
          add({ strategy: "role", label: "getByRole", value: role, name: shown, exact, count, score: SCORE.role });
        } else {
          add({ strategy: "role", label: "getByRole", value: role, count: sameRole.length, score: SCORE.role - 30 });
        }
      }
      if (["input", "textarea", "select"].includes(tag)) {
        const label = getLabelText(el) || normalizeText(el.getAttribute("aria-label"));
        if (label) {
          const controls = all.filter((c) => ["INPUT", "TEXTAREA", "SELECT"].includes(c.tagName));
          const labels = controls.map((c) => getLabelText(c) || normalizeText(c.getAttribute("aria-label")));
          const { value: shown, exact, count } = matchName(labels, label);
          add({ strategy: "label", label: "getByLabel", value: shown, exact, count, score: SCORE.label });
        }
      }
      for (const [a, strategy, label] of [
        ["placeholder", "placeholder", "getByPlaceholder"],
        ["alt", "altText", "getByAltText"],
        ["title", "title", "getByTitle"]
      ]) {
        const v = normalizeText(el.getAttribute(a));
        if (!v) continue;
        const values = all.filter((e) => e.hasAttribute(a)).map((e) => normalizeText(e.getAttribute(a)));
        const { exact, count } = pickExact(values, v);
        add({ strategy, label, value: v, exact, count, score: SCORE[strategy] });
      }
      const text2 = !["input", "textarea", "select"].includes(tag) ? shortText(el) : null;
      if (text2) {
        const t = ci(text2);
        const holders = (exact2) => all.filter((e) => {
          if (SKIP_TEXT_TAGS.has(e.tagName)) return false;
          const own = normalizeText(e.textContent);
          const hit = exact2 ? own === text2 : ci(own).includes(t);
          if (!hit) return false;
          return !Array.from(e.children).some((c) => {
            if (SKIP_TEXT_TAGS.has(c.tagName)) return false;
            const ct = normalizeText(c.textContent);
            return exact2 ? ct === text2 : ci(ct).includes(t);
          });
        }).length;
        const loose = holders(false);
        const strict = loose > 1 ? holders(true) : loose;
        const exact = loose > 1 && strict < loose;
        add({ strategy: "text", label: "getByText", value: text2, exact, count: exact ? strict : loose, score: SCORE.text });
      }
    }
    add({ strategy: "css", label: "locator (CSS)", value: css, count: countCss(root, css), score: cssScore(css) - 15 });
    if (xpaths.length) {
      const best2 = [...xpaths].sort((a, b) => (SCORE[b.kind] ?? 0) - (SCORE[a.kind] ?? 0)).find((x) => countXPath(doc, x.value) === 1) ?? xpaths[xpaths.length - 1];
      add({ strategy: "xpath", label: "locator (XPath)", value: best2.value, count: countXPath(doc, best2.value), score: (SCORE[best2.kind] ?? 40) - 15 });
    }
    return out;
  }

  // src/engine/format.ts
  function dq(value) {
    return JSON.stringify(value);
  }
  function sq(value) {
    return "'" + value.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029") + "'";
  }
  function str(value, lang) {
    return lang === "js" ? sq(value) : dq(value);
  }
  var SELENIUM_JAVA = {
    id: "id",
    name: "name",
    className: "className",
    tagName: "tagName",
    linkText: "linkText",
    partialLinkText: "partialLinkText",
    css: "cssSelector",
    xpath: "xpath"
  };
  var SELENIUM_PY = {
    id: "ID",
    name: "NAME",
    className: "CLASS_NAME",
    tagName: "TAG_NAME",
    linkText: "LINK_TEXT",
    partialLinkText: "PARTIAL_LINK_TEXT",
    css: "CSS_SELECTOR",
    xpath: "XPATH"
  };
  var SELENIUM_JS = {
    id: "id",
    name: "name",
    className: "className",
    tagName: "css",
    linkText: "linkText",
    partialLinkText: "partialLinkText",
    css: "css",
    xpath: "xpath"
  };
  function seleniumBy(strategy, value, lang) {
    if (lang === "python") return `By.${SELENIUM_PY[strategy]}, ${dq(value)}`;
    if (lang === "java") return `By.${SELENIUM_JAVA[strategy]}(${dq(value)})`;
    return `By.${SELENIUM_JS[strategy]}(${sq(value)})`;
  }
  function seleniumFind(context, strategy, value, lang) {
    const by = seleniumBy(strategy, value, lang);
    if (lang === "python") return `${context}.find_element(${by})`;
    return `${context}.findElement(${by})`;
  }
  function seleniumContext(hosts, lang) {
    let ctx = "driver";
    for (const host of hosts ?? []) {
      if (lang === "java") ctx = `${seleniumFind(ctx, "css", host, lang)}.getShadowRoot()`;
      else if (lang === "python") ctx = `${seleniumFind(ctx, "css", host, lang)}.shadow_root`;
      else ctx = `(await (await ${seleniumFind(ctx, "css", host, lang)}).getShadowRoot())`;
    }
    return ctx;
  }
  function frameSwitchSelenium(frames, lang) {
    return frames.map((f) => {
      if (lang === "java") return `driver.switchTo().frame(${seleniumFind("driver", "css", f, lang)});`;
      if (lang === "python") return `driver.switch_to.frame(${seleniumFind("driver", "css", f, lang)})`;
      return `await driver.switchTo().frame(await ${seleniumFind("driver", "css", f, lang)});`;
    });
  }
  function formatSelenium(loc, lang, frames) {
    const find = seleniumFind(seleniumContext(loc.hosts, lang), loc.strategy, loc.value, lang);
    const line = lang === "js" ? `await ${find}` : find;
    return [...frameSwitchSelenium(frames, lang), line].join("\n");
  }
  var PW_METHOD = {
    text: ["getByText", "get_by_text", "GetByTextOptions"],
    label: ["getByLabel", "get_by_label", "GetByLabelOptions"],
    placeholder: ["getByPlaceholder", "get_by_placeholder", "GetByPlaceholderOptions"],
    altText: ["getByAltText", "get_by_alt_text", "GetByAltTextOptions"],
    title: ["getByTitle", "get_by_title", "GetByTitleOptions"]
  };
  function playwrightCall(loc, lang, owner = "Page") {
    const s = loc.strategy;
    const locator = (v) => `locator(${str(v, lang)})`;
    if (s === "css" || s === "xpath") {
      return [...loc.hosts ?? [], loc.value].map(locator).join(".");
    }
    if (s === "testId") return `${lang === "python" ? "get_by_test_id" : "getByTestId"}(${str(loc.value, lang)})`;
    if (s === "role") {
      const role = loc.value;
      if (lang === "java") {
        const enumName = `AriaRole.${role.toUpperCase()}`;
        if (!loc.name) return `getByRole(${enumName})`;
        return `getByRole(${enumName}, new ${owner}.GetByRoleOptions().setName(${dq(loc.name)})${loc.exact ? ".setExact(true)" : ""})`;
      }
      if (lang === "python") {
        if (!loc.name) return `get_by_role(${dq(role)})`;
        return `get_by_role(${dq(role)}, name=${dq(loc.name)}${loc.exact ? ", exact=True" : ""})`;
      }
      if (!loc.name) return `getByRole(${sq(role)})`;
      return `getByRole(${sq(role)}, { name: ${sq(loc.name)}${loc.exact ? ", exact: true" : ""} })`;
    }
    const [camel2, snake2, optionsClass] = PW_METHOD[s];
    if (lang === "java") return `${camel2}(${dq(loc.value)}${loc.exact ? `, new ${owner}.${optionsClass}().setExact(true)` : ""})`;
    if (lang === "python") return `${snake2}(${dq(loc.value)}${loc.exact ? ", exact=True" : ""})`;
    return `${camel2}(${sq(loc.value)}${loc.exact ? ", { exact: true }" : ""})`;
  }
  function playwrightReceiver(frames, lang) {
    const method = lang === "python" ? "frame_locator" : "frameLocator";
    return ["page", ...frames.map((f) => `${method}(${str(f, lang)})`)].join(".");
  }
  function formatPlaywright(loc, lang, frames) {
    return `${playwrightReceiver(frames, lang)}.${playwrightCall(loc, lang, frames.length ? "FrameLocator" : "Page")}`;
  }
  function formatLocator(loc, lang, frames = []) {
    return loc.framework === "selenium" ? formatSelenium(loc, lang, frames) : formatPlaywright(loc, lang, frames);
  }
  function playwrightExpr(loc, lang, receiver = "page") {
    return `${receiver}.${playwrightCall(loc, lang)}`;
  }

  // src/engine/options.ts
  var MARK = "__OPTION__";
  var MAX_ITEMS = 200;
  var FIELD_TAGS = /* @__PURE__ */ new Set(["INPUT", "TEXTAREA", "SELECT", "IMG", "IFRAME", "svg"]);
  function text(el) {
    return normalizeText(el.textContent);
  }
  function signature(el) {
    return `${el.tagName}|${el.getAttribute("role") ?? ""}`;
  }
  function anchorXPath(el, doc) {
    const own = uniqueAttrXPath(el, doc);
    if (own) return own;
    const steps = [];
    for (let cur = el; cur && cur.tagName !== "HTML"; cur = cur.parentElement) {
      const parent = cur.parentElement;
      const same = parent ? Array.from(parent.children).filter((c) => c.tagName === cur.tagName) : [];
      steps.unshift(same.length > 1 ? `${cur.tagName.toLowerCase()}[${same.indexOf(cur) + 1}]` : cur.tagName.toLowerCase());
      const anchor = parent ? uniqueAttrXPath(parent, doc) : null;
      if (anchor) {
        const xp = `${anchor}/${steps.join("/")}`;
        if (countXPath(doc, xp) === 1) return xp;
      }
    }
    return absoluteXPath(el);
  }
  function distinguishingAttr(items) {
    const preferred = ["value", "data-value", "data-option", "data-key", "aria-label", "title", "name", "data-id"];
    const extra = Array.from(items[0].attributes).map((a) => a.name).filter((n) => n.startsWith("data-") && !preferred.includes(n));
    for (const n of [...preferred, ...extra]) {
      const vals = items.map((i) => i.getAttribute(n));
      if (vals.some((v) => !v || !v.trim() || looksDynamic(v))) continue;
      if (new Set(vals).size === vals.length) return n;
    }
    return null;
  }
  function listItems(listbox) {
    const roles = Array.from(listbox.querySelectorAll("[role=option]"));
    if (roles.length) return roles;
    const opts = Array.from(listbox.querySelectorAll("option"));
    if (opts.length) return opts;
    return Array.from(listbox.querySelectorAll("li"));
  }
  function optionText(el) {
    return text(el) || normalizeText(el.getAttribute("value")) || normalizeText(el.getAttribute("label"));
  }
  function controlledList(el) {
    const doc = el.ownerDocument;
    for (const a of ["aria-controls", "aria-owns"]) {
      const ids = el.getAttribute(a)?.split(/\s+/) ?? [];
      for (const id of ids) {
        const target = id ? doc.getElementById(id) : null;
        if (target) return target;
      }
    }
    const list = el.getAttribute("list");
    return list ? doc.getElementById(list) : null;
  }
  function detectOptionGroup(el) {
    const doc = el.ownerDocument;
    const scope = scopeOf(el);
    if (scope.hosts.length) return null;
    const root = scope.root;
    const select = el.tagName === "SELECT" ? el : el.closest("select");
    if (select) {
      const options = Array.from(select.options).map((o) => normalizeText(o.textContent)).filter(Boolean);
      if (!options.length) return null;
      const trigger = bestCss(select, root);
      return {
        kind: "select",
        options,
        trigger,
        current: el.tagName === "OPTION" ? normalizeText(el.textContent) : void 0,
        xpath: `${anchorXPath(select, doc)}/option[normalize-space()=${xpathLiteral(MARK)}]`
      };
    }
    const radio = el.matches("input[type=radio]") ? el : el.closest("label")?.querySelector("input[type=radio]");
    if (radio && radio.name) {
      const scopeEl = radio.form ?? doc;
      const radios = Array.from(scopeEl.querySelectorAll("input[type=radio]")).filter((r) => r.name === radio.name);
      if (radios.length >= 2) {
        const values = radios.map((r) => r.value);
        const options = radios.map((r) => getLabelText(r) || r.value);
        const base = `input[type='radio'][name=${cssString(radio.name)}]`;
        return {
          kind: "radio",
          options,
          values,
          current: getLabelText(radio) || radio.value,
          css: `${base}[value=${cssString(MARK)}]`,
          cssAttr: "value",
          xpath: `//input[@type='radio' and @name=${xpathLiteral(radio.name)} and @value=${xpathLiteral(MARK)}]`,
          container: radio.form ? bestCss(radio.form, root) : void 0,
          itemRole: "radio"
        };
      }
    }
    const role = getRole(el);
    const list = controlledList(el);
    if ((role === "combobox" || el.tagName === "INPUT") && list) {
      const items = listItems(list);
      const options = items.map(optionText).filter(Boolean).slice(0, MAX_ITEMS);
      const itemTag = items[0]?.getAttribute("role") === "option" ? "*[@role='option']" : items[0]?.tagName.toLowerCase() ?? "*[@role='option']";
      const datalist = list.tagName === "DATALIST";
      return {
        kind: "combobox",
        options,
        trigger: bestCss(el, root),
        xpath: datalist ? "" : `${anchorXPath(list, doc)}//${itemTag}[normalize-space()=${xpathLiteral(MARK)}]`,
        container: !datalist && list.id ? bestCss(list, root) : void 0,
        itemRole: datalist ? void 0 : "option"
      };
    }
    if (FIELD_TAGS.has(el.tagName)) return null;
    let item = el;
    for (let depth = 0; item && depth < 4; depth++, item = item.parentElement) {
      const parent = item.parentElement;
      if (!parent || parent === doc.body || parent === doc.documentElement) break;
      if (FIELD_TAGS.has(item.tagName)) continue;
      const sig = signature(item);
      const siblings = Array.from(parent.children).filter((c) => signature(c) === sig);
      if (siblings.length < 2 || siblings.length > MAX_ITEMS) continue;
      const texts = siblings.map(text);
      const withText = texts.filter((t) => t && t.length <= 60);
      if (withText.length < siblings.length * 0.8 || new Set(withText).size < withText.length * 0.8) continue;
      if (siblings.some((s) => s.querySelectorAll("*").length > 30)) continue;
      const itemTag = item.tagName.toLowerCase();
      const itemRole = getRole(item);
      const isButtons = itemRole === "button" || itemRole === "radio" || itemRole === "tab" || itemTag === "button";
      const containerX = anchorXPath(parent, doc);
      const roleAttr = item.getAttribute("role");
      const step = roleAttr ? `${itemTag}[@role=${xpathLiteral(roleAttr)}]` : itemTag;
      const group = {
        kind: isButtons ? "buttons" : "list",
        options: texts,
        current: optionText(item),
        xpath: `${containerX}/${step}[normalize-space()=${xpathLiteral(MARK)}]`,
        container: bestCss(parent, root),
        itemRole: itemRole && ["button", "option", "menuitem", "tab", "radio", "link", "checkbox", "treeitem"].includes(itemRole) && getAccessibleName(item) ? itemRole : void 0
      };
      const attrName = distinguishingAttr(siblings);
      if (attrName) {
        const values = siblings.map((s) => s.getAttribute(attrName));
        const base = `${group.container} > ${itemTag}`;
        const ok = values.every((v) => countCss(root, `${base}[${attrName}=${cssString(v)}]`) === 1);
        if (ok) {
          group.css = `${base}[${attrName}=${cssString(MARK)}]`;
          group.cssAttr = attrName;
          group.values = values;
        }
      }
      if (parent.id) {
        const opener = doc.querySelector(`[aria-controls~=${cssString(parent.id)}], [aria-owns~=${cssString(parent.id)}]`);
        if (opener) {
          group.kind = "combobox";
          group.trigger = bestCss(opener, root);
        }
      }
      return group;
    }
    return null;
  }
  function templateExpr(template, lang) {
    const [before, after] = template.split(MARK);
    if (lang === "java") return `String.format(${dq(before.replace(/%/g, "%%") + "%s" + after.replace(/%/g, "%%"))}, option)`;
    if (lang === "python") return `f${dq(before.replace(/[{}]/g, (c) => c + c) + "{option}" + after.replace(/[{}]/g, (c) => c + c))}`;
    const esc = (s) => s.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
    return "`" + esc(before) + "${option}" + esc(after) + "`";
  }
  function optionDecl(value, lang) {
    if (lang === "java") return `String option = ${dq(value)};`;
    if (lang === "python") return `option = ${dq(value)}`;
    return `const option = ${sq(value)};`;
  }
  function seleniumFrameLines(frames, lang) {
    return frames.map((f) => {
      if (lang === "java") return `driver.switchTo().frame(driver.findElement(By.cssSelector(${dq(f)})));`;
      if (lang === "python") return `driver.switch_to.frame(driver.find_element(By.CSS_SELECTOR, ${dq(f)}))`;
      return `await driver.switchTo().frame(await driver.findElement(By.css(${sq(f)})));`;
    });
  }
  function seleniumClick(by, expr, lang) {
    if (lang === "java") return `driver.findElement(By.${by === "css" ? "cssSelector" : "xpath"}(${expr})).click();`;
    if (lang === "python") return `driver.find_element(By.${by === "css" ? "CSS_SELECTOR" : "XPATH"}, ${expr}).click()`;
    return `await driver.findElement(By.${by}(${expr})).click();`;
  }
  function seleniumClickCss(css, lang) {
    return seleniumClick("css", lang === "js" ? sq(css) : dq(css), lang);
  }
  function optionCode(g, framework, lang, option, frames = []) {
    const value = g.values && g.options.includes(option) ? g.values[g.options.indexOf(option)] : option;
    const out = [];
    if (framework === "selenium") {
      const pre = seleniumFrameLines(frames, lang);
      if (g.kind === "select" && g.trigger) {
        const t = g.trigger;
        const line = lang === "java" ? `new Select(driver.findElement(By.cssSelector(${dq(t)}))).selectByVisibleText(option);` : lang === "python" ? `Select(driver.find_element(By.CSS_SELECTOR, ${dq(t)})).select_by_visible_text(option)` : `await new Select(await driver.findElement(By.css(${sq(t)}))).selectByVisibleText(option);`;
        const imp = lang === "java" ? "// import org.openqa.selenium.support.ui.Select;" : lang === "python" ? "from selenium.webdriver.support.ui import Select" : "const { Select } = require('selenium-webdriver/lib/select');";
        out.push({ label: "Select class (any option)", code: [imp, ...pre, optionDecl(option, lang), line].join("\n") });
      }
      const open = g.kind === "combobox" && g.trigger ? [seleniumClickCss(g.trigger, lang)] : [];
      if (g.css) {
        out.push({ label: `CSS by ${g.cssAttr} (any option)`, code: [...pre, ...open, optionDecl(value, lang), seleniumClick("css", templateExpr(g.css, lang), lang)].join("\n") });
      }
      if (g.xpath) {
        out.push({ label: `XPath by ${g.xpath.includes("@value=") ? "value" : "text"} (any option)`, code: [...pre, ...open, optionDecl(option, lang), seleniumClick("xpath", templateExpr(g.xpath, lang), lang)].join("\n") });
      }
      if (g.kind === "combobox" && !g.xpath && g.trigger) {
        const t = g.trigger;
        const line = lang === "java" ? `driver.findElement(By.cssSelector(${dq(t)})).sendKeys(option);` : lang === "python" ? `driver.find_element(By.CSS_SELECTOR, ${dq(t)}).send_keys(option)` : `await driver.findElement(By.css(${sq(t)})).sendKeys(option);`;
        out.push({ label: "Type the option (any option)", code: [...pre, optionDecl(option, lang), line].join("\n") });
      }
      return out;
    }
    const recv = playwrightReceiver(frames, lang);
    const s = (v) => lang === "js" ? sq(v) : dq(v);
    const end = lang === "java" || lang === "js" ? ";" : "";
    const aw = lang === "js" ? "await " : "";
    const loc = (css) => `${recv}.locator(${s(css)})`;
    const opt = (method) => lang === "python" ? method.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`) : method;
    if (g.kind === "select" && g.trigger) {
      out.push({ label: "selectOption (any option)", code: [optionDecl(option, lang), `${aw}${loc(g.trigger)}.${opt("selectOption")}(option)${end}`].join("\n") });
      return out;
    }
    if (g.kind === "combobox" && !g.xpath && g.trigger) {
      out.push({ label: "fill (any option)", code: [optionDecl(option, lang), `${aw}${loc(g.trigger)}.fill(option)${end}`].join("\n") });
      return out;
    }
    const lines = [optionDecl(option, lang)];
    const owner = g.container ? "Locator" : frames.length ? "FrameLocator" : "Page";
    if (g.kind === "combobox" && g.trigger) lines.unshift(`${aw}${loc(g.trigger)}.click()${end}`);
    const scope = g.container ? loc(g.container) : recv;
    const action = g.kind === "radio" ? "check" : "click";
    if (g.itemRole) {
      const call = lang === "java" ? `getByRole(AriaRole.${g.itemRole.toUpperCase()}, new ${owner}.GetByRoleOptions().setName(option).setExact(true))` : lang === "python" ? `get_by_role(${dq(g.itemRole)}, name=option, exact=True)` : `getByRole(${sq(g.itemRole)}, { name: option, exact: true })`;
      out.push({ label: "getByRole (any option)", code: [...lines, `${aw}${scope}.${call}.${action}()${end}`].join("\n") });
    } else {
      const call = lang === "java" ? `getByText(option, new ${owner}.GetByTextOptions().setExact(true))` : lang === "python" ? "get_by_text(option, exact=True)" : "getByText(option, { exact: true })";
      out.push({ label: "getByText (any option)", code: [...lines, `${aw}${scope}.${call}.${action}()${end}`].join("\n") });
    }
    if (g.css) {
      const cssLines = [...lines];
      cssLines[cssLines.length - 1] = optionDecl(value, lang);
      out.push({ label: `CSS by ${g.cssAttr} (any option)`, code: [...cssLines, `${aw}${recv}.locator(${templateExpr(g.css, lang)}).${action}()${end}`].join("\n") });
    }
    return out;
  }

  // src/engine/pageobject.ts
  var INTERACTIVE = [
    "input:not([type=hidden])",
    "textarea",
    "select",
    "button",
    "a[href]",
    "[role=button]",
    "[role=link]",
    "[role=checkbox]",
    "[role=tab]",
    "[role=menuitem]",
    "[role=switch]"
  ].join(",");
  var MAX_FIELDS = 40;
  function kindOf(el) {
    const tag = el.tagName.toLowerCase();
    const role = el.getAttribute("role");
    if (tag === "input") {
      const t = (el.getAttribute("type") || "text").toLowerCase();
      if (t === "checkbox" || role === "switch") return "checkbox";
      if (t === "radio") return "radio";
      if (["submit", "button", "reset", "image"].includes(t)) return "button";
      return "input";
    }
    if (tag === "textarea") return "textarea";
    if (tag === "select") return "select";
    if (role === "checkbox" || role === "switch") return "checkbox";
    if (tag === "a" || role === "link") return "link";
    return "button";
  }
  var SUFFIX = {
    input: "Input",
    textarea: "Input",
    checkbox: "Checkbox",
    radio: "Radio",
    select: "Select",
    button: "Button",
    link: "Link"
  };
  function words(text2) {
    return text2.replace(/([a-z])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean).slice(0, 4);
  }
  function camel(parts) {
    const s = parts.map((w, i) => i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()).join("");
    return /^[0-9]/.test(s) ? `field${s}` : s;
  }
  function pascal(text2) {
    const s = words(text2).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join("");
    return s && !/^[0-9]/.test(s) ? s : "My";
  }
  function baseName(el) {
    const candidates = [
      getLabelText(el),
      getAccessibleName(el),
      el.getAttribute("placeholder"),
      el.getAttribute("name"),
      el.id,
      el.getAttribute("data-testid"),
      normalizeText(el.textContent)
    ];
    for (const c of candidates) {
      const w = words(c ?? "");
      if (w.length) return camel(w);
    }
    return el.tagName.toLowerCase();
  }
  function best(list) {
    return list.find((l) => l.count === 1) ?? list[0];
  }
  function buildPageModel(container, title) {
    const els = [container, ...Array.from(container.querySelectorAll(INTERACTIVE))].filter((e, i) => (i > 0 || e.matches(INTERACTIVE)) && !isHidden(e)).slice(0, MAX_FIELDS);
    const used = /* @__PURE__ */ new Map();
    const fields = [];
    for (const el of els) {
      const set = generateLocators(el);
      if (!set.selenium.length || !set.playwright.length) continue;
      const kind = kindOf(el);
      let name = baseName(el);
      const suffix = SUFFIX[kind];
      if (!name.toLowerCase().endsWith(suffix.toLowerCase())) name += suffix;
      const n = (used.get(name) ?? 0) + 1;
      used.set(name, n);
      if (n > 1) name += n;
      fields.push({ name, kind, selenium: best(set.selenium), playwright: best(set.playwright) });
    }
    return { className: `${pascal(title)}Page`, fields };
  }
  var snake = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  var upperSnake = (s) => snake(s).toUpperCase();
  var cap = (s) => s[0].toUpperCase() + s.slice(1);
  function actionBase(f) {
    const suffix = SUFFIX[f.kind];
    const base = f.name.replace(new RegExp(`${suffix}\\d*$`), "") || f.name;
    return cap(base);
  }
  function seleniumJava(m) {
    const needSelect = m.fields.some((f) => f.kind === "select");
    const lines = [
      "import org.openqa.selenium.By;",
      "import org.openqa.selenium.WebDriver;",
      ...needSelect ? ["import org.openqa.selenium.support.ui.Select;"] : [],
      "",
      `public class ${m.className} {`,
      "    private final WebDriver driver;",
      "",
      ...m.fields.map((f) => `    private final By ${f.name} = ${seleniumBy(f.selenium.strategy, f.selenium.value, "java")};`),
      "",
      `    public ${m.className}(WebDriver driver) {`,
      "        this.driver = driver;",
      "    }"
    ];
    for (const f of m.fields) {
      const b = actionBase(f);
      lines.push("");
      if (f.kind === "input" || f.kind === "textarea") {
        lines.push(`    public void enter${b}(String value) {`, `        driver.findElement(${f.name}).clear();`, `        driver.findElement(${f.name}).sendKeys(value);`, "    }");
      } else if (f.kind === "select") {
        lines.push(`    public void select${b}(String visibleText) {`, `        new Select(driver.findElement(${f.name})).selectByVisibleText(visibleText);`, "    }");
      } else {
        lines.push(`    public void click${b}${f.kind === "link" ? "Link" : f.kind === "button" ? "Button" : ""}() {`, `        driver.findElement(${f.name}).click();`, "    }");
      }
    }
    lines.push("}");
    return lines.join("\n");
  }
  function seleniumPython(m) {
    const needSelect = m.fields.some((f) => f.kind === "select");
    const lines = [
      "from selenium.webdriver.common.by import By",
      ...needSelect ? ["from selenium.webdriver.support.ui import Select"] : [],
      "",
      "",
      `class ${m.className}:`,
      ...m.fields.map((f) => `    ${upperSnake(f.name)} = (${seleniumBy(f.selenium.strategy, f.selenium.value, "python")})`),
      "",
      "    def __init__(self, driver):",
      "        self.driver = driver"
    ];
    for (const f of m.fields) {
      const b = snake(actionBase(f));
      const loc = `self.${upperSnake(f.name)}`;
      lines.push("");
      if (f.kind === "input" || f.kind === "textarea") {
        lines.push(`    def enter_${b}(self, value):`, `        element = self.driver.find_element(*${loc})`, "        element.clear()", "        element.send_keys(value)");
      } else if (f.kind === "select") {
        lines.push(`    def select_${b}(self, visible_text):`, `        Select(self.driver.find_element(*${loc})).select_by_visible_text(visible_text)`);
      } else {
        lines.push(`    def click_${b}${f.kind === "link" ? "_link" : f.kind === "button" ? "_button" : ""}(self):`, `        self.driver.find_element(*${loc}).click()`);
      }
    }
    return lines.join("\n");
  }
  function seleniumJs(m) {
    const lines = [
      "const { By } = require('selenium-webdriver');",
      "",
      `class ${m.className} {`,
      "  constructor(driver) {",
      "    this.driver = driver;",
      ...m.fields.map((f) => `    this.${f.name} = ${seleniumBy(f.selenium.strategy, f.selenium.value, "js")};`),
      "  }"
    ];
    for (const f of m.fields) {
      const b = actionBase(f);
      lines.push("");
      if (f.kind === "input" || f.kind === "textarea") {
        lines.push(`  async enter${b}(value) {`, `    const el = await this.driver.findElement(this.${f.name});`, "    await el.clear();", "    await el.sendKeys(value);", "  }");
      } else if (f.kind === "select") {
        lines.push(`  async select${b}(visibleText) {`, `    await this.driver.findElement(this.${f.name}).sendKeys(visibleText);`, "  }");
      } else {
        lines.push(`  async click${b}${f.kind === "link" ? "Link" : f.kind === "button" ? "Button" : ""}() {`, `    await this.driver.findElement(this.${f.name}).click();`, "  }");
      }
    }
    lines.push("}", "", `module.exports = { ${m.className} };`);
    return lines.join("\n");
  }
  function playwrightJava(m) {
    const lines = [
      "import com.microsoft.playwright.Locator;",
      "import com.microsoft.playwright.Page;",
      "import com.microsoft.playwright.options.AriaRole;",
      "",
      `public class ${m.className} {`,
      "    private final Page page;",
      ...m.fields.map((f) => `    private final Locator ${f.name};`),
      "",
      `    public ${m.className}(Page page) {`,
      "        this.page = page;",
      ...m.fields.map((f) => `        this.${f.name} = ${playwrightExpr(f.playwright, "java")};`),
      "    }"
    ];
    for (const f of m.fields) {
      const b = actionBase(f);
      lines.push("");
      if (f.kind === "input" || f.kind === "textarea") lines.push(`    public void enter${b}(String value) {`, `        ${f.name}.fill(value);`, "    }");
      else if (f.kind === "select") lines.push(`    public void select${b}(String option) {`, `        ${f.name}.selectOption(option);`, "    }");
      else if (f.kind === "checkbox") lines.push(`    public void check${b}() {`, `        ${f.name}.check();`, "    }");
      else lines.push(`    public void click${b}${f.kind === "link" ? "Link" : f.kind === "button" ? "Button" : ""}() {`, `        ${f.name}.click();`, "    }");
    }
    lines.push("}");
    return lines.join("\n");
  }
  function playwrightPython(m) {
    const lines = [
      "from playwright.sync_api import Page",
      "",
      "",
      `class ${m.className}:`,
      "    def __init__(self, page: Page):",
      "        self.page = page",
      ...m.fields.map((f) => `        self.${snake(f.name)} = ${playwrightExpr(f.playwright, "python")}`)
    ];
    for (const f of m.fields) {
      const b = snake(actionBase(f));
      const loc = `self.${snake(f.name)}`;
      lines.push("");
      if (f.kind === "input" || f.kind === "textarea") lines.push(`    def enter_${b}(self, value: str):`, `        ${loc}.fill(value)`);
      else if (f.kind === "select") lines.push(`    def select_${b}(self, option: str):`, `        ${loc}.select_option(option)`);
      else if (f.kind === "checkbox") lines.push(`    def check_${b}(self):`, `        ${loc}.check()`);
      else lines.push(`    def click_${b}${f.kind === "link" ? "_link" : f.kind === "button" ? "_button" : ""}(self):`, `        ${loc}.click()`);
    }
    return lines.join("\n");
  }
  function playwrightTs(m) {
    const lines = [
      "import { type Locator, type Page } from '@playwright/test';",
      "",
      `export class ${m.className} {`,
      "  readonly page: Page;",
      ...m.fields.map((f) => `  readonly ${f.name}: Locator;`),
      "",
      "  constructor(page: Page) {",
      "    this.page = page;",
      ...m.fields.map((f) => `    this.${f.name} = ${playwrightExpr(f.playwright, "js")};`),
      "  }"
    ];
    for (const f of m.fields) {
      const b = actionBase(f);
      lines.push("");
      if (f.kind === "input" || f.kind === "textarea") lines.push(`  async enter${b}(value: string) {`, `    await this.${f.name}.fill(value);`, "  }");
      else if (f.kind === "select") lines.push(`  async select${b}(option: string) {`, `    await this.${f.name}.selectOption(option);`, "  }");
      else if (f.kind === "checkbox") lines.push(`  async check${b}() {`, `    await this.${f.name}.check();`, "  }");
      else lines.push(`  async click${b}${f.kind === "link" ? "Link" : f.kind === "button" ? "Button" : ""}() {`, `    await this.${f.name}.click();`, "  }");
    }
    lines.push("}");
    return lines.join("\n");
  }
  function formatPageObject(m, framework, lang) {
    if (!m.fields.length) return "// No buttons, links or form fields found inside the pinned element.";
    if (framework === "selenium") return lang === "java" ? seleniumJava(m) : lang === "python" ? seleniumPython(m) : seleniumJs(m);
    return lang === "java" ? playwrightJava(m) : lang === "python" ? playwrightPython(m) : playwrightTs(m);
  }

  // src/content/messages.ts
  function isFrameMessage(data) {
    return typeof data === "object" && data !== null && typeof data.__lp === "string";
  }
  var KIND = {
    a: "link",
    button: "button",
    select: "dropdown",
    textarea: "text area",
    img: "image",
    form: "form",
    label: "label",
    li: "list item",
    ul: "list",
    ol: "list",
    table: "table",
    tr: "table row",
    td: "table cell",
    th: "table header",
    h1: "heading",
    h2: "heading",
    h3: "heading",
    h4: "heading",
    h5: "heading",
    h6: "heading",
    iframe: "iframe",
    option: "option",
    nav: "navigation",
    p: "paragraph",
    span: "text",
    div: "block"
  };
  var INPUT_KIND = {
    checkbox: "checkbox",
    radio: "radio button",
    submit: "button",
    button: "button",
    reset: "button",
    password: "password field",
    email: "email field",
    number: "number field",
    search: "search field",
    date: "date field",
    file: "file upload",
    range: "slider",
    tel: "phone field"
  };
  function describe(el) {
    const tag = el.tagName.toLowerCase();
    const kind = tag === "input" ? INPUT_KIND[(el.getAttribute("type") || "text").toLowerCase()] ?? "text field" : KIND[tag] ?? `<${tag}>`;
    if (tag === "html" || tag === "body") return "whole page";
    const raw = normalizeText(el.innerText ?? el.textContent);
    const text2 = raw.length <= 60 ? raw : "";
    const name = cleanName(getAccessibleName(el) || el.getAttribute("placeholder") || text2);
    return name && name.length <= 80 ? `${kind} "${name.length > 40 ? name.slice(0, 40) + "..." : name}"` : kind;
  }
  function h(tag, props = {}, children = []) {
    const el = document.createElement(tag);
    Object.assign(el, props);
    for (const c of children) el.append(c);
    return el;
  }

  // src/content/styles.ts
  var BOX_STYLES = `
:host { all: initial; }
* { box-sizing: border-box; }
/* Page styles can reach the host element and leak inherited properties into it, so reset them here. */
.panel, .tag, .box, .match {
  letter-spacing: normal; word-spacing: normal; text-transform: none; text-shadow: none; text-indent: 0;
  font-style: normal; font-variant: normal; text-align: left; direction: ltr; visibility: visible;
  white-space: normal; writing-mode: horizontal-tb; color-scheme: light; cursor: default;
}
.box {
  position: fixed; pointer-events: none; z-index: 2147483646;
  border: 2px solid #2563eb; background: rgba(37, 99, 235, 0.12); border-radius: 2px;
  transition: all 60ms ease-out; display: none;
}
.box.pinned { border-color: #16a34a; background: rgba(22, 163, 74, 0.12); }
.tag {
  position: fixed; line-height: 1.4; pointer-events: none; z-index: 2147483647; display: none;
  font: 600 11px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  background: #1e3a8a; color: #fff; padding: 2px 6px; border-radius: 3px; white-space: nowrap;
  max-width: 60vw; overflow: hidden; text-overflow: ellipsis;
}
.match {
  position: fixed; pointer-events: none; z-index: 2147483645;
  border: 2px dashed #ea580c; background: rgba(234, 88, 12, 0.10); border-radius: 2px;
}
`;
  var PANEL_STYLES = `
* { box-sizing: border-box; }
.panel {
  position: fixed; right: 12px; bottom: 12px; z-index: 2147483647; width: 480px; max-width: calc(100vw - 24px);
  max-height: min(70vh, 560px); display: flex; flex-direction: column;
  font: 12px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #0f172a;
  background: #fff; border: 1px solid #cbd5e1; border-radius: 10px;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.25);
}
.panel.min > :not(.head) { display: none; }
.head { cursor: move; user-select: none; touch-action: none; }
.head select, .head button { cursor: pointer; }
.panel > * { flex-shrink: 0; }
.panel > .list, .panel > .pane { flex: 1 1 auto; min-height: 0; }
.pane > * { flex-shrink: 0; }
.head { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
.title { font-weight: 700; font-size: 13px; }
.status { color: #475569; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
select, button { font: inherit; color: inherit; }
select { border: 1px solid #cbd5e1; border-radius: 6px; padding: 2px 4px; background: #fff; }
.iconbtn { border: none; background: none; cursor: pointer; font-size: 16px; line-height: 1; padding: 2px 4px; color: #475569; }
.iconbtn:hover { color: #0f172a; }
.tabs { display: flex; gap: 4px; padding: 6px 10px 0; border-bottom: 1px solid #e2e8f0; align-items: flex-end; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
.tab, .pinbtn { white-space: nowrap; flex-shrink: 0; }
.tab {
  border: 1px solid transparent; border-bottom: none; background: none; cursor: pointer;
  padding: 5px 10px; border-radius: 6px 6px 0 0; color: #475569; font-weight: 600;
}
.tab.active { background: #f1f5f9; border-color: #e2e8f0; color: #1d4ed8; }
.spacer { flex: 1; }
.pinbtn {
  margin-bottom: 4px; border: 1px solid #cbd5e1; background: #fff; border-radius: 6px;
  padding: 2px 8px; cursor: pointer;
}
.el { padding: 6px 10px; font-size: 12px; line-height: 1.5; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #334155; background: #f8fafc; border-bottom: 1px solid #e2e8f0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.list { overflow: auto; padding: 4px 0; }
.row { padding: 6px 10px; border-bottom: 1px solid #f1f5f9; }
.row:hover { background: #f8fafc; }
.meta { display: flex; align-items: center; gap: 6px; margin-bottom: 3px; }
.label { font-weight: 600; color: #334155; }
.badge { font-size: 10px; font-weight: 700; padding: 0 6px; border-radius: 999px; }
.badge.ok { background: #dcfce7; color: #166534; }
.badge.many { background: #fef3c7; color: #92400e; }
.badge.none { background: #fee2e2; color: #991b1b; }
.copy {
  margin-left: auto; border: 1px solid #2563eb; color: #2563eb; background: #fff;
  border-radius: 6px; padding: 1px 8px; cursor: pointer; font-weight: 600;
}
.copy:hover { background: #2563eb; color: #fff; }
.copy.done { border-color: #16a34a; background: #16a34a; color: #fff; }
code {
  display: block; font: 11.5px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  background: #0f172a; color: #e2e8f0; padding: 5px 8px; border-radius: 6px;
  white-space: pre-wrap; word-break: break-all; cursor: pointer;
}
.empty { padding: 16px 10px; color: #64748b; text-align: center; }
.notes { padding: 6px 10px; background: #fffbeb; color: #78350f; border-bottom: 1px solid #fde68a; font-size: 11.5px; }
.notes div + div { margin-top: 3px; }
.badge.best { background: #dbeafe; color: #1e40af; }
.pane { padding: 8px 10px; overflow: auto; display: flex; flex-direction: column; gap: 8px; }
.hint { color: #64748b; font-size: 11.5px; }
textarea.input {
  width: 100%; min-height: 58px; resize: vertical; font: 11.5px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 8px; color: #0f172a; background: #fff;
}
textarea.input:focus { outline: 2px solid #93c5fd; border-color: #2563eb; }
.result { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.result .big { font-weight: 700; font-size: 13px; }
.ok-text { color: #166534; } .warn-text { color: #92400e; } .err-text { color: #991b1b; }
.mlist { display: flex; flex-direction: column; gap: 2px; }
.mitem { font-family: ui-monospace, monospace; font-size: 11px; color: #334155; padding: 2px 6px; border-radius: 4px; cursor: default; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mitem:hover { background: #ffedd5; }
.sub { font-weight: 700; color: #334155; margin-top: 4px; }
.primary { border: 1px solid #2563eb; background: #2563eb; color: #fff; border-radius: 6px; padding: 3px 10px; cursor: pointer; font-weight: 600; }
.primary:hover { background: #1d4ed8; }
pre.code {
  margin: 0; font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: #0f172a; color: #e2e8f0;
  padding: 8px; border-radius: 6px; white-space: pre; overflow: auto; max-height: 300px;
}
.link { background: none; border: none; color: #2563eb; cursor: pointer; padding: 0; font-size: 11px; text-decoration: underline; }
.group { margin: 6px 10px; padding: 8px; border: 1px solid #bfdbfe; background: #eff6ff; border-radius: 8px; display: flex; flex-direction: column; gap: 5px; }
.gtitle { font-weight: 700; color: #1e3a8a; }
.chips { display: flex; flex-wrap: wrap; gap: 4px; }
.chip { border: 1px solid #93c5fd; background: #fff; color: #1e40af; border-radius: 999px; padding: 0 8px; cursor: pointer; font-size: 11px; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip.on { background: #2563eb; color: #fff; border-color: #2563eb; }
.why { margin-top: 4px; color: #1e40af; font-size: 11.5px; }
ul.tips { margin: 0; padding-left: 18px; color: #78350f; font-size: 11.5px; }
ul.tips li + li { margin-top: 3px; }
.foot { padding: 5px 10px; color: #64748b; border-top: 1px solid #e2e8f0; font-size: 11px; }
kbd { font: 10px ui-monospace, monospace; border: 1px solid #cbd5e1; border-bottom-width: 2px; border-radius: 4px; padding: 0 4px; background: #f8fafc; }
`;

  // src/content/agent.ts
  var CONTAINER_MIN_FIELDS = 2;
  var FIELD_SELECTOR = "input:not([type=hidden]),textarea,select,button,a[href],[role=button],[role=link]";
  function pageContainer(el) {
    for (let cur = el; cur; cur = cur.parentElement) {
      if (cur.querySelectorAll(FIELD_SELECTOR).length >= CONTAINER_MIN_FIELDS) return cur;
      if (cur.tagName === "BODY") return cur;
    }
    return el.ownerDocument.body;
  }
  function snippetOf(el) {
    const html = el.outerHTML.replace(/\s+/g, " ");
    return html.length > 1500 ? html.slice(0, 1500) + " ..." : html;
  }
  var Agent = class {
    id = Math.random().toString(36).slice(2);
    isTop = window.top === window;
    host = document.createElement("locator-picker-root");
    // Closed, so locator counts and the tester never see the picker's own UI.
    shadow = this.host.attachShadow({ mode: "closed" });
    box = h("div", { className: "box" });
    tag = h("div", { className: "tag" });
    matchLayer = h("div");
    current = null;
    pinned = false;
    ownsPin = false;
    frame = 0;
    timer = 0;
    point = { x: 0, y: 0 };
    /** Top frame only: receives selections and Esc presses. */
    onSelection = () => {
    };
    onEscape = () => {
    };
    onStop = () => {
    };
    start() {
      this.host.style.setProperty("all", "initial", "important");
      this.shadow.append(h("style", { textContent: BOX_STYLES }), this.box, this.tag, this.matchLayer);
      document.documentElement.append(this.host);
      window.addEventListener("mousemove", this.onMove, true);
      window.addEventListener("click", this.onClick, true);
      for (const t of BLOCKED) window.addEventListener(t, this.onBlock, true);
      window.addEventListener("keydown", this.onKey, true);
      window.addEventListener("scroll", this.redraw, true);
      window.addEventListener("resize", this.redraw, true);
      window.addEventListener("message", this.onMessage);
      document.addEventListener("mouseleave", this.onLeave);
    }
    stop() {
      window.removeEventListener("mousemove", this.onMove, true);
      window.removeEventListener("click", this.onClick, true);
      for (const t of BLOCKED) window.removeEventListener(t, this.onBlock, true);
      window.removeEventListener("keydown", this.onKey, true);
      window.removeEventListener("scroll", this.redraw, true);
      window.removeEventListener("resize", this.redraw, true);
      window.removeEventListener("message", this.onMessage);
      document.removeEventListener("mouseleave", this.onLeave);
      cancelAnimationFrame(this.frame);
      clearTimeout(this.timer);
      this.host.remove();
      this.onStop();
    }
    /** Apply a command here and pass it down to child frames. */
    command(command) {
      if (command.cmd === "stop") {
        this.broadcast(command);
        this.stop();
        return;
      }
      if (command.cmd === "unpin") {
        this.pinned = false;
        this.ownsPin = false;
        this.box.classList.remove("pinned");
      } else if (command.cmd === "pinned") {
        this.pinned = true;
        this.ownsPin = command.owner === this.id;
        if (!this.ownsPin) this.hideBox();
      }
      this.broadcast(command);
    }
    /** Outline every element that a tested locator matches (top frame only). */
    showMatches(elements) {
      this.matchLayer.replaceChildren();
      for (const el of elements.slice(0, 50)) {
        const r = el.getBoundingClientRect();
        this.matchLayer.append(h("div", { className: "match" }));
        Object.assign(this.matchLayer.lastChild.style, {
          left: `${r.left}px`,
          top: `${r.top}px`,
          width: `${r.width}px`,
          height: `${r.height}px`
        });
      }
      this.lastMatches = elements;
    }
    lastMatches = [];
    // ------------------------------------------------------------- internals
    isOwn(target) {
      return target === this.host;
    }
    select(el, pin) {
      if (el === this.current && !pin) return;
      this.current = el;
      this.drawBox();
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => {
        if (this.current !== el) return;
        const sel = {
          agentId: this.id,
          describe: describe(el),
          set: generateLocators(el),
          frames: [],
          pinned: pin,
          snippet: snippetOf(el),
          group: detectOptionGroup(el)
        };
        if (pin) {
          const container = pageContainer(el);
          sel.page = buildPageModel(container, container.getAttribute("aria-label") || document.title || "My");
        }
        this.report(sel);
      }, pin ? 0 : 80);
    }
    report(sel) {
      if (this.isTop) this.onSelection(sel);
      else this.post(window.parent, { __lp: "sel", sel });
    }
    post(target, msg) {
      target.postMessage(msg, "*");
    }
    broadcast(command) {
      for (const f of Array.from(document.querySelectorAll("iframe, frame"))) {
        if (f.contentWindow) this.post(f.contentWindow, { __lp: "cmd", command });
      }
    }
    hideBox() {
      this.box.style.display = "none";
      this.tag.style.display = "none";
    }
    drawBox() {
      const el = this.current;
      if (!el || !el.isConnected) return this.hideBox();
      const r = el.getBoundingClientRect();
      Object.assign(this.box.style, {
        display: "block",
        left: `${r.left}px`,
        top: `${r.top}px`,
        width: `${r.width}px`,
        height: `${r.height}px`
      });
      this.box.classList.toggle("pinned", this.pinned && this.ownsPin);
      this.tag.textContent = `${describe(el)}  ${Math.round(r.width)}\xD7${Math.round(r.height)}`;
      const tagTop = r.top > 22 ? r.top - 22 : r.bottom + 4;
      Object.assign(this.tag.style, { display: "block", left: `${Math.max(0, r.left)}px`, top: `${tagTop}px` });
    }
    /** Where the hovered element is, so the panel can stay out of its way. */
    currentRect() {
      return this.current?.isConnected ? this.current.getBoundingClientRect() : null;
    }
    redraw = () => {
      if (this.pinned && !this.ownsPin) return;
      this.drawBox();
      if (this.lastMatches.length) this.showMatches(this.lastMatches);
    };
    onMove = (e) => {
      this.point = { x: e.clientX, y: e.clientY };
      if (this.pinned || this.isOwn(e.target)) return;
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => {
        const el = deepElementFromPoint(document, this.point.x, this.point.y);
        if (el && el !== this.host) this.select(el, false);
      });
    };
    onLeave = () => {
      if (!this.pinned) {
        this.hideBox();
        this.current = null;
      }
    };
    /** Stop the page from reacting to clicks while picking. */
    onBlock = (e) => {
      if (this.isOwn(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    onClick = (e) => {
      if (this.isOwn(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const el = deepElementFromPoint(document, e.clientX, e.clientY);
      if (!el || el === this.host) return;
      this.pinned = true;
      this.ownsPin = true;
      this.select(el, true);
    };
    onKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (this.isTop) this.onEscape();
      else this.post(window.parent, { __lp: "esc" });
    };
    onMessage = (e) => {
      if (!isFrameMessage(e.data)) return;
      const msg = e.data;
      if (msg.__lp === "cmd") {
        if (e.source === window.parent && window.parent !== window) this.command(msg.command);
        return;
      }
      const frameEl = Array.from(document.querySelectorAll("iframe, frame")).find((f) => f.contentWindow === e.source);
      if (!frameEl) return;
      if (msg.__lp === "esc") {
        if (this.isTop) this.onEscape();
        else this.post(window.parent, msg);
        return;
      }
      const sel = msg.sel;
      if (!sel || !sel.set || !Array.isArray(sel.frames)) return;
      sel.frames.unshift(bestCss(frameEl, scopeOf(frameEl).root));
      if (!this.pinned || !this.ownsPin) {
        this.hideBox();
        this.current = null;
      }
      this.report(sel);
    };
  };
  var BLOCKED = ["mousedown", "mouseup", "pointerdown", "pointerup", "dblclick", "contextmenu", "auxclick"];

  // src/engine/advice.ts
  function whyBest(loc) {
    const v = loc.value;
    switch (loc.strategy) {
      case "testId":
        return "Uses a test id, which developers add for automation, so it rarely changes.";
      case "id":
        return "Uses the element id. Ids are unique on a page and seldom change.";
      case "name":
        return "Uses the name attribute, which forms keep stable because the server reads it.";
      case "role":
        return "Finds the element the way a user does, by its role and visible name. It survives layout and class changes.";
      case "label":
        return "Uses the visible label of the field. It survives layout and class changes.";
      case "placeholder":
        return "Uses the hint text inside the field. It changes only when the wording changes.";
      case "altText":
        return "Uses the image description, which is stable and good for accessibility.";
      case "title":
        return "Uses the title tooltip text.";
      case "text":
        return "Uses the visible text. It breaks if the wording changes or the page is translated.";
      case "linkText":
      case "partialLinkText":
        return "Uses the link text. It breaks if the wording changes or the page is translated.";
      case "className":
        return "Uses a class name. Classes are for styling and can change in a redesign.";
      case "tagName":
        return "Uses only the tag name, which is unique here by chance.";
      case "css":
        if (v.startsWith("#")) return "Uses the element id. Ids are unique on a page and seldom change.";
        if (/^\[data-/.test(v) || /\[data-[\w-]+=/.test(v)) return "Uses a data attribute, which developers often add for testing.";
        if (/nth-of-type|nth-child/.test(v)) return "Uses the position on the page. It breaks if elements are added or moved.";
        return "Uses attributes of the element itself, not its position.";
      case "xpath":
        if (/^\/html|^\/body/.test(v)) return "Absolute path from the top of the page. It breaks on almost any layout change.";
        if (/@id=|@data-|@name=/.test(v)) return "Uses a stable attribute of the element.";
        if (/label/.test(v)) return "Finds the field through its visible label.";
        if (/normalize-space|text\(\)/.test(v)) return "Uses the visible text. It breaks if the wording changes or the page is translated.";
        return "Unique on this page.";
    }
    return "Unique on this page.";
  }
  function lintLocator(input) {
    const tips = [];
    const s = input;
    if (/["'`]\s*\/(html|body)\b|^\s*\/(html|body)\b/.test(s)) {
      tips.push("Absolute XPath from /html breaks on almost any layout change. Start from a nearby element with an id or a label instead.");
    }
    if (/\]\s*\[\s*\d+\s*\]|\/[a-z*]+\[\d+\]|nth-child|nth-of-type|\.nth\(|\.first\(|\.last\(/i.test(s)) {
      tips.push("This depends on position (an index, nth, first or last). It breaks if elements are added, removed or reordered.");
    }
    if (/text\(\)\s*=/.test(s)) {
      tips.push("text()='...' fails when the text has extra spaces or child tags. normalize-space()='...' is safer.");
    }
    const values = Array.from(s.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)).map((m) => m[2]);
    const pieces = values.flatMap((v) => v.split(/[^\w:-]+/)).filter(Boolean);
    if (pieces.some((p) => looksDynamic(p))) {
      tips.push("Part of this looks generated (long numbers, hashes or CSS-in-JS classes). Such values often change on every build or page load.");
    }
    const classChain = s.match(/(\.[A-Za-z_][\w-]*){4,}/);
    if (classChain) tips.push("A long chain of classes breaks when the styling changes. One meaningful class or an attribute is enough.");
    if (/\/\/\*\[/.test(s) || /^\s*\*\s*$/.test(s)) tips.push("Matching any tag (*) is slow on big pages and can match more than you expect. Name the tag.");
    if (/By\.(className|CLASS_NAME)/.test(s) && /\s/.test(values[0] ?? "")) tips.push("By.className accepts one class. Use By.cssSelector for several.");
    return tips;
  }

  // src/engine/fixer.ts
  var INTERACTIVE2 = /* @__PURE__ */ new Set(["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA", "LABEL", "OPTION"]);
  function locatorClues(input) {
    const tags = /* @__PURE__ */ new Set();
    const values = [];
    for (const m of input.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)) values.push(m[2]);
    for (const m of input.matchAll(/[#.]([A-Za-z_][\w-]*)/g)) values.push(m[1]);
    for (const m of input.matchAll(/(?:^|[\s/>(+~,])([a-z][a-z0-9]*)(?=[\[.#:\s>)]|$)/g)) tags.add(m[1]);
    for (const m of input.matchAll(/\/\/?([a-z][a-z0-9]*)/g)) tags.add(m[1]);
    const words2 = /* @__PURE__ */ new Set();
    for (const v of values) {
      for (const piece of v.split(/[^A-Za-z0-9]+/)) {
        const w = piece.toLowerCase();
        if (w.length >= 2 && !/^(by|id|css|xpath|text|name|class|contains|normalize|space|div|span|and|or|the|page|driver)$/.test(w)) words2.add(w);
      }
    }
    return { tags, words: Array.from(words2) };
  }
  function haystack(el) {
    const parts = [
      el.id,
      el.getAttribute("name"),
      el.getAttribute("class"),
      el.getAttribute("data-testid"),
      el.getAttribute("aria-label"),
      el.getAttribute("placeholder"),
      el.getAttribute("title"),
      el.getAttribute("alt"),
      el.getAttribute("value"),
      el.getAttribute("href"),
      el.getAttribute("type"),
      getAccessibleName(el),
      normalizeText(el.textContent).slice(0, 120)
    ];
    return parts.filter(Boolean).join(" ").toLowerCase();
  }
  function suggestSimilar(doc, input, limit = 3) {
    const { tags, words: words2 } = locatorClues(input);
    if (!words2.length) return [];
    const scored = [];
    for (const el of deepElements(doc)) {
      if (isHidden(el)) continue;
      const hay = haystack(el);
      if (!hay) continue;
      const tokens = new Set(hay.split(/[^a-z0-9]+/));
      const strong = [el.id, el.getAttribute("name"), el.getAttribute("data-testid"), el.getAttribute("class")].filter(Boolean).join(" ").toLowerCase();
      let score = 0;
      const reasons = [];
      for (const w of words2) {
        if (tokens.has(w)) {
          score += 3;
          reasons.push(w);
        } else if (hay.includes(w)) {
          score += 1;
          reasons.push(w);
        }
        if (strong.includes(w)) score += 2;
      }
      if (!score) continue;
      const tag = el.tagName.toLowerCase();
      if (tags.has(tag)) score += 2;
      if (INTERACTIVE2.has(el.tagName)) score += 1;
      score -= Math.min(2, el.querySelectorAll("*").length / 20);
      scored.push({ element: el, score, reasons });
    }
    scored.sort((a, b) => b.score - a.score);
    const floor = scored.length ? scored[0].score * 0.6 : 0;
    const out = [];
    for (const s of scored) {
      if (s.score < floor) break;
      if (out.some((o) => s.element.contains(o.element) || o.element.contains(s.element))) continue;
      out.push(s);
      if (out.length >= limit) break;
    }
    return out;
  }

  // src/engine/tester.ts
  function readLiteral(src, i) {
    const q = src[i];
    if (q === '"' || q === "'" || q === "`") {
      let out = "";
      let j = i + 1;
      while (j < src.length && src[j] !== q) {
        if (src[j] === "\\" && j + 1 < src.length) {
          const n = src[j + 1];
          out += n === "n" ? "\n" : n === "t" ? "	" : n;
          j += 2;
        } else {
          out += src[j++];
        }
      }
      return j < src.length ? { value: out, end: j + 1 } : null;
    }
    if (q === "/") {
      let j = i + 1;
      let body = "";
      while (j < src.length && src[j] !== "/") {
        if (src[j] === "\\") {
          body += src[j] + (src[j + 1] ?? "");
          j += 2;
        } else body += src[j++];
      }
      if (j >= src.length) return null;
      const flags = /^[a-z]*/.exec(src.slice(j + 1))[0];
      try {
        return { value: new RegExp(body, flags), end: j + 1 + flags.length };
      } catch {
        return null;
      }
    }
    return null;
  }
  function literals(args) {
    const out = [];
    for (let i = 0; i < args.length; i++) {
      const c = args[i];
      const prev = args.slice(0, i).trimEnd().slice(-1);
      if (c === '"' || c === "'" || c === "`" || c === "/" && (prev === "" || prev === "," || prev === ":" || prev === "(" || prev === "=")) {
        const lit = readLiteral(args, i);
        if (lit) {
          out.push(lit.value);
          i = lit.end - 1;
        }
      }
    }
    return out;
  }
  function calls(src) {
    const out = [];
    const re = /([A-Za-z_][\w.]*)\s*\(/g;
    let m;
    while (m = re.exec(src)) {
      let depth = 1;
      let j = re.lastIndex;
      while (j < src.length && depth > 0) {
        const c = src[j];
        if (c === '"' || c === "'" || c === "`") {
          const lit = readLiteral(src, j);
          j = lit ? lit.end : j + 1;
          continue;
        }
        if (c === "(") depth++;
        if (c === ")") depth--;
        j++;
      }
      const args = src.slice(re.lastIndex, j - 1);
      out.push({ name: m[1], args });
      re.lastIndex = m.index + m[0].length;
    }
    return out;
  }
  function str2(m) {
    return typeof m === "string" ? m : m ? m.source : "";
  }
  function optName(args) {
    const m = /(?:\bname\s*[:=]\s*|setName\s*\(\s*)/.exec(args);
    if (!m) return void 0;
    return literals(args.slice(m.index + m[0].length))[0];
  }
  function optExact(args) {
    return /\bexact\s*[:=]\s*(true|True)\b|setExact\s*\(\s*true\s*\)/.test(args);
  }
  function selectorStep(sel) {
    const s = sel.trim();
    const eng = /^(css|xpath|text|id|data-testid|data-test-id|data-test)\s*=\s*(.*)$/s.exec(s);
    if (eng) {
      const [, e, v] = eng;
      if (e === "css") return { kind: "css", value: v, pierce: true };
      if (e === "xpath") return { kind: "xpath", value: v };
      if (e === "text") {
        const quoted = /^["'](.*)["']$/s.exec(v);
        return { kind: "text", value: quoted ? quoted[1] : v, exact: Boolean(quoted) };
      }
      if (e === "data-testid") return { kind: "testId", value: v.replace(/^["']|["']$/g, "") };
      return { kind: "css", value: `[${e}=${JSON.stringify(v.replace(/^["']|["']$/g, ""))}]`, pierce: true };
    }
    if (s.startsWith("/") || s.startsWith("(") || s.startsWith("..")) return { kind: "xpath", value: s };
    return { kind: "css", value: s, pierce: true };
  }
  var SELENIUM_BY = {
    id: "seleniumId",
    ID: "seleniumId",
    name: "seleniumName",
    NAME: "seleniumName",
    className: "seleniumClass",
    CLASS_NAME: "seleniumClass",
    tagName: "seleniumTag",
    TAG_NAME: "seleniumTag",
    cssSelector: "css",
    css: "css",
    CSS_SELECTOR: "css",
    xpath: "xpath",
    XPATH: "xpath",
    linkText: "linkText",
    LINK_TEXT: "linkText",
    partialLinkText: "partialLinkText",
    PARTIAL_LINK_TEXT: "partialLinkText"
  };
  function seleniumStep(kind, value) {
    if (kind === "css") return { kind: "css", value, pierce: false };
    return { kind, value };
  }
  function parseLocator(input) {
    const src = input.trim();
    if (!src) throw new Error("Type a locator first.");
    const steps = [];
    let framework = "";
    const pyBy = /By\.([A-Z_]+)\s*,\s*/g;
    let pm;
    const pySteps = [];
    while (pm = pyBy.exec(src)) {
      const kind = SELENIUM_BY[pm[1]];
      const lit = literals(src.slice(pm.index + pm[0].length))[0];
      if (!kind || typeof lit !== "string") throw new Error(`Unknown Selenium strategy By.${pm[1]}`);
      pySteps.push(seleniumStep(kind, lit));
    }
    if (pySteps.length) return { steps: pySteps, framework: "Selenium" };
    const found = calls(src);
    for (const c of found) {
      const name = c.name.split(".").pop();
      const lits = literals(c.args);
      if (/(^|\.)By$/.test(c.name.split(".").slice(0, -1).join(".")) || c.name.startsWith("By.")) {
        const kind = SELENIUM_BY[name];
        if (!kind) throw new Error(`Unknown Selenium strategy By.${name}`);
        steps.push(seleniumStep(kind, str2(lits[0])));
        framework = "Selenium";
        continue;
      }
      switch (name) {
        case "getByRole":
        case "get_by_role": {
          const roleEnum = /AriaRole\.([A-Z_]+)/.exec(c.args);
          const role = roleEnum ? roleEnum[1].toLowerCase() : str2(lits[0]);
          steps.push({ kind: "role", role, name: optName(c.args), exact: optExact(c.args) });
          break;
        }
        case "getByText":
        case "get_by_text":
          steps.push({ kind: "text", value: lits[0] ?? "", exact: optExact(c.args) });
          break;
        case "getByLabel":
        case "get_by_label":
          steps.push({ kind: "label", value: lits[0] ?? "", exact: optExact(c.args) });
          break;
        case "getByPlaceholder":
        case "get_by_placeholder":
          steps.push({ kind: "placeholder", value: lits[0] ?? "", exact: optExact(c.args) });
          break;
        case "getByAltText":
        case "get_by_alt_text":
          steps.push({ kind: "altText", value: lits[0] ?? "", exact: optExact(c.args) });
          break;
        case "getByTitle":
        case "get_by_title":
          steps.push({ kind: "title", value: lits[0] ?? "", exact: optExact(c.args) });
          break;
        case "getByTestId":
        case "get_by_test_id":
          steps.push({ kind: "testId", value: str2(lits[0]) });
          break;
        case "locator":
          steps.push(selectorStep(str2(lits[0])));
          break;
        case "nth": {
          const n = /-?\d+/.exec(c.args);
          steps.push({ kind: "nth", index: n ? Number(n[0]) : 0 });
          break;
        }
        case "first":
          steps.push({ kind: "nth", index: 0 });
          break;
        case "last":
          steps.push({ kind: "nth", index: -1 });
          break;
        case "frameLocator":
        case "frame_locator":
        case "contentFrame":
        case "content_frame":
        case "frame":
          if (/switch/i.test(c.name) || /frame_?[lL]ocator|content_?[fF]rame/.test(name)) {
            throw new Error("Frame steps are not supported in the tester yet. Test the part after the frame on its own.");
          }
          break;
        default:
          break;
      }
      if (!framework && steps.length) framework = "Playwright";
    }
    if (!steps.length) {
      steps.push(selectorStep(src.replace(/^["'`]|["'`]$/g, "")));
      framework = "";
    }
    return { steps, framework };
  }
  function textMatches(value, m, exact) {
    if (m instanceof RegExp) return m.test(value);
    if (exact) return value === normalizeText(m);
    return value.toLowerCase().includes(normalizeText(m).toLowerCase());
  }
  function deepDescendants(scope, pierce) {
    const out = [];
    const walk = (root) => {
      for (const el of Array.from(root.querySelectorAll("*"))) {
        if (el.tagName === PICKER_TAG) continue;
        out.push(el);
        if (pierce && el.shadowRoot && el.shadowRoot.mode === "open") walk(el.shadowRoot);
      }
    };
    walk(scope);
    return out;
  }
  function cssIn(scope, sel, pierce) {
    const out = Array.from(scope.querySelectorAll(sel));
    if (pierce) {
      for (const el of deepDescendants(scope, false)) {
        const sr = el.shadowRoot;
        if (sr && sr.mode === "open") out.push(...cssIn(sr, sel, true));
      }
    }
    return out;
  }
  function xpathIn(doc, scope, xp) {
    const res = doc.evaluate(xp, scope, null, 7, null);
    const out = [];
    for (let i = 0; i < res.snapshotLength; i++) {
      const n = res.snapshotItem(i);
      if (n && n.nodeType === 1) out.push(n);
    }
    return out;
  }
  var SKIP = /* @__PURE__ */ new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "TITLE"]);
  function runStep(doc, scopes, step, prev) {
    if (step.kind === "nth") {
      const i = step.index < 0 ? prev.length + step.index : step.index;
      return prev[i] ? [prev[i]] : [];
    }
    const out = /* @__PURE__ */ new Set();
    for (const scope of scopes) {
      let hits = [];
      switch (step.kind) {
        case "css":
          hits = cssIn(scope, step.value, step.pierce);
          break;
        case "xpath":
          hits = xpathIn(doc, scope, step.value);
          break;
        case "seleniumId":
          hits = Array.from(scope.querySelectorAll("[id]")).filter((e) => e.id === step.value);
          break;
        case "seleniumName":
          hits = Array.from(scope.querySelectorAll("[name]")).filter((e) => e.getAttribute("name") === step.value);
          break;
        case "seleniumClass":
          if (/\s/.test(step.value.trim())) throw new Error("By.className takes one class. Use By.cssSelector for several.");
          hits = Array.from(scope.querySelectorAll("[class]")).filter((e) => e.classList.contains(step.value));
          break;
        case "seleniumTag":
          hits = Array.from(scope.querySelectorAll(step.value));
          break;
        case "linkText":
          hits = Array.from(scope.querySelectorAll("a[href]")).filter((a) => normalizeText(a.textContent) === step.value.trim());
          break;
        case "partialLinkText":
          hits = Array.from(scope.querySelectorAll("a[href]")).filter((a) => normalizeText(a.textContent).includes(step.value));
          break;
        case "testId":
          hits = deepDescendants(scope, true).filter((e) => e.getAttribute("data-testid") === step.value);
          break;
        case "role":
          hits = deepDescendants(scope, true).filter((e) => getRole(e) === step.role && !isHidden(e) && (step.name === void 0 || textMatches(getAccessibleName(e), step.name, step.exact)));
          break;
        case "label":
          hits = deepDescendants(scope, true).filter((e) => {
            if (!["INPUT", "TEXTAREA", "SELECT"].includes(e.tagName) && !e.hasAttribute("aria-label") && !e.hasAttribute("aria-labelledby")) return false;
            const label = getLabelText(e) || getAccessibleName(e);
            return Boolean(label) && textMatches(label, step.value, step.exact);
          });
          break;
        case "placeholder":
        case "altText":
        case "title": {
          const a = step.kind === "altText" ? "alt" : step.kind;
          hits = deepDescendants(scope, true).filter((e) => e.hasAttribute(a) && textMatches(normalizeText(e.getAttribute(a)), step.value, step.exact));
          break;
        }
        case "text": {
          const m = (e) => !SKIP.has(e.tagName) && textMatches(normalizeText(e.textContent), step.value, step.exact);
          hits = deepDescendants(scope, true).filter((e) => m(e) && !Array.from(e.children).some(m));
          break;
        }
      }
      hits.forEach((h2) => out.add(h2));
    }
    return Array.from(out);
  }
  var KIND_LABEL = {
    css: "CSS selector",
    xpath: "XPath",
    seleniumId: "By.id",
    seleniumName: "By.name",
    seleniumClass: "By.className",
    seleniumTag: "By.tagName",
    linkText: "By.linkText",
    partialLinkText: "By.partialLinkText",
    role: "getByRole",
    text: "getByText",
    label: "getByLabel",
    placeholder: "getByPlaceholder",
    altText: "getByAltText",
    title: "getByTitle",
    testId: "getByTestId",
    nth: "nth"
  };
  function testLocator(doc, input) {
    let parsed;
    try {
      parsed = parseLocator(input);
    } catch (e) {
      return { ok: false, understood: "", matches: [], error: e.message };
    }
    const understood = `${parsed.framework} ${parsed.steps.map((s) => KIND_LABEL[s.kind]).join(" > ")}`.trim();
    try {
      let matches = [];
      let scopes = [doc];
      for (const step of parsed.steps) {
        matches = runStep(doc, scopes, step, matches);
        scopes = matches;
      }
      return { ok: true, understood, matches };
    } catch (e) {
      return { ok: false, understood, matches: [], error: `This locator is not valid: ${e.message}` };
    }
  }

  // src/engine/types.ts
  var LANG_LABELS = {
    java: "Java",
    python: "Python",
    js: "JS/TS"
  };

  // src/content/panel.ts
  var DEFAULT_PREFS = { lang: "java", framework: "selenium" };
  var TAB_LABELS = {
    selenium: "Selenium",
    playwright: "Playwright",
    test: "Test",
    page: "POM"
  };
  var TAB_TITLES = {
    selenium: "Selenium locators",
    playwright: "Playwright locators",
    test: "Test your own locator",
    page: "Page Object Model class for the pinned area"
  };
  var Panel = class {
    constructor(agent) {
      this.agent = agent;
    }
    panel = h("div", { className: "panel" });
    head = h("div", { className: "head", title: "Drag to move" });
    minBtn = h("button", { className: "iconbtn", title: "Minimize" });
    /** Position the user dragged the panel to, or null to place it automatically. */
    dragged = null;
    minimized = false;
    targetRect = null;
    statusEl = h("span", { className: "status" });
    elInfo = h("div", { className: "el" });
    body = h("div", { className: "list" });
    pinBtn = h("button", { className: "pinbtn" });
    langSelect = h("select", { title: "Code language" });
    tabs = {};
    tab = "selenium";
    prefs = { ...DEFAULT_PREFS };
    sel = null;
    chosenOption = null;
    // Test tab state survives tab switches.
    testInput = h("textarea", {
      className: "input",
      spellcheck: false,
      rows: 2,
      placeholder: `Type or paste one locator, e.g. By.xpath("//button[text()='Login']") or page.getByRole('button', { name: 'Login' })`
    });
    testOut = h("div", { className: "pane-out" });
    testTimer = 0;
    async start() {
      try {
        const stored = await chrome.storage.sync.get(DEFAULT_PREFS);
        this.prefs = { ...DEFAULT_PREFS, ...stored };
      } catch {
      }
      this.tab = this.prefs.framework;
      this.build();
      this.agent.onSelection = (sel) => this.onSelection(sel);
      this.agent.onEscape = () => this.onEscape();
      this.render();
    }
    // ------------------------------------------------------------- building
    build() {
      for (const [value, label] of Object.entries(LANG_LABELS)) this.langSelect.append(h("option", { value, textContent: label }));
      this.langSelect.value = this.prefs.lang;
      this.langSelect.addEventListener("change", () => {
        this.prefs.lang = this.langSelect.value;
        this.save();
        this.render();
      });
      const tabRow = h("div", { className: "tabs" });
      for (const t of Object.keys(TAB_LABELS)) {
        const b = h("button", { className: "tab", textContent: TAB_LABELS[t], title: TAB_TITLES[t] });
        b.addEventListener("click", () => {
          this.tab = t;
          if (t === "selenium" || t === "playwright") {
            this.prefs.framework = t;
            this.save();
          }
          this.render();
        });
        this.tabs[t] = b;
        tabRow.append(b);
      }
      tabRow.append(h("span", { className: "spacer" }), this.pinBtn);
      this.pinBtn.addEventListener("click", () => {
        if (this.sel?.pinned) this.agent.command({ cmd: "unpin" });
        if (this.sel) this.sel.pinned = false;
        this.render();
      });
      const close = h("button", { className: "iconbtn", title: "Close (Esc)", textContent: "\xD7" });
      close.addEventListener("click", () => this.agent.command({ cmd: "stop" }));
      this.testInput.addEventListener("input", () => {
        const v = this.testInput.value;
        if (/[\r\n]/.test(v)) {
          const pos = this.testInput.selectionStart;
          const before = v.slice(0, pos).replace(/\s*[\r\n]+\s*/g, " ").length;
          this.testInput.value = v.replace(/\s*[\r\n]+\s*/g, " ");
          this.testInput.setSelectionRange(before, before);
        }
        clearTimeout(this.testTimer);
        this.testTimer = window.setTimeout(() => this.runTest(), 300);
      });
      this.testInput.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          clearTimeout(this.testTimer);
          this.runTest();
        }
      }, true);
      const settings = h("button", { className: "link", textContent: "Settings" });
      settings.addEventListener("click", () => chrome.runtime.sendMessage({ type: "openOptions" }));
      this.minBtn.addEventListener("click", () => {
        this.minimized = !this.minimized;
        this.render();
      });
      this.head.append(h("span", { className: "title", textContent: "Locator Picker" }), this.statusEl, this.langSelect, this.minBtn, close);
      this.enableDrag();
      window.addEventListener("resize", () => this.place());
      new ResizeObserver(() => this.place()).observe(this.panel);
      this.panel.append(
        this.head,
        tabRow,
        this.elInfo,
        this.body,
        h("div", { className: "foot" }, [
          "Hover to inspect. Click to pin. ",
          h("kbd", { textContent: "Esc" }),
          " unpins or closes. ",
          settings
        ])
      );
      this.agent.shadow.append(h("style", { textContent: PANEL_STYLES }), this.panel);
    }
    save() {
      try {
        void chrome.storage.sync.set(this.prefs);
      } catch {
      }
    }
    // ------------------------------------------------------------- events
    onSelection(sel) {
      if (this.sel?.pinned && !sel.pinned) return;
      this.sel = sel;
      this.chosenOption = null;
      if (sel.pinned) this.agent.command({ cmd: "pinned", owner: sel.agentId });
      this.targetRect = this.elementRect(sel);
      if (this.tab === "test") {
        this.renderHeader();
        this.place();
        return;
      }
      this.render();
    }
    onEscape() {
      if (this.sel?.pinned) {
        this.agent.command({ cmd: "unpin" });
        this.sel.pinned = false;
        this.render();
      } else {
        this.agent.command({ cmd: "stop" });
      }
    }
    // ------------------------------------------------------------- rendering
    /** Where the selected element is on screen. For iframes, the outermost iframe stands in for it. */
    elementRect(sel) {
      if (!sel.frames.length) return this.agent.currentRect();
      try {
        return document.querySelector(sel.frames[0])?.getBoundingClientRect() ?? null;
      } catch {
        return null;
      }
    }
    /** Put the panel in the first corner that does not cover the element, unless the user moved it. */
    place() {
      const p = this.panel;
      const w = p.offsetWidth;
      const hgt = p.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const m = 12;
      let x;
      let y;
      if (this.dragged) {
        x = this.dragged.x;
        y = this.dragged.y;
      } else {
        const corners = [
          { x: vw - w - m, y: vh - hgt - m },
          { x: m, y: vh - hgt - m },
          { x: vw - w - m, y: m },
          { x: m, y: m }
        ];
        const r = this.targetRect;
        const overlap = (c) => {
          if (!r) return 0;
          const ox = Math.max(0, Math.min(c.x + w, r.right) - Math.max(c.x, r.left));
          const oy = Math.max(0, Math.min(c.y + hgt, r.bottom) - Math.max(c.y, r.top));
          return ox * oy;
        };
        const best2 = corners.find((c) => overlap(c) === 0) ?? [...corners].sort((a, b) => overlap(a) - overlap(b))[0];
        x = best2.x;
        y = best2.y;
      }
      x = Math.min(Math.max(m, x), Math.max(m, vw - w - m));
      y = Math.min(Math.max(m, y), Math.max(m, vh - hgt - m));
      Object.assign(p.style, { left: `${x}px`, top: `${y}px`, right: "auto", bottom: "auto" });
    }
    enableDrag() {
      let start = null;
      this.head.addEventListener("pointerdown", (e) => {
        if (e.target.closest("button, select")) return;
        const r = this.panel.getBoundingClientRect();
        start = { px: e.clientX, py: e.clientY, x: r.left, y: r.top };
        this.head.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      this.head.addEventListener("pointermove", (e) => {
        if (!start) return;
        this.dragged = { x: start.x + e.clientX - start.px, y: start.y + e.clientY - start.py };
        this.place();
      });
      const end = (e) => {
        if (!start) return;
        start = null;
        this.head.releasePointerCapture(e.pointerId);
      };
      this.head.addEventListener("pointerup", end);
      this.head.addEventListener("pointercancel", end);
      this.head.addEventListener("dblclick", (e) => {
        if (e.target.closest("button, select")) return;
        this.dragged = null;
        this.place();
      });
    }
    renderHeader() {
      this.panel.classList.toggle("min", this.minimized);
      this.minBtn.textContent = this.minimized ? "\u25A1" : "\u2013";
      this.minBtn.title = this.minimized ? "Restore" : "Minimize";
      for (const t of Object.keys(this.tabs)) this.tabs[t].classList.toggle("active", t === this.tab);
      const pinned = Boolean(this.sel?.pinned);
      this.statusEl.textContent = pinned ? "Pinned" : "Hovering";
      this.pinBtn.textContent = "Unpin";
      this.pinBtn.style.visibility = pinned ? "visible" : "hidden";
      const frameNote = this.sel?.frames.length ? `  (inside ${this.sel.frames.length} iframe${this.sel.frames.length > 1 ? "s" : ""})` : "";
      this.elInfo.textContent = this.sel ? this.sel.describe + frameNote : "No element selected";
      this.elInfo.style.display = this.tab === "test" ? "none" : "";
    }
    render() {
      this.renderBody();
      this.place();
    }
    renderBody() {
      this.renderHeader();
      this.body.replaceChildren();
      this.body.className = this.tab === "selenium" || this.tab === "playwright" ? "list" : "pane";
      if (this.tab !== "test") this.agent.showMatches([]);
      switch (this.tab) {
        case "selenium":
        case "playwright":
          return this.renderLocators(this.tab);
        case "test":
          return this.renderTest();
        case "page":
          return this.renderPage();
      }
    }
    empty(text2) {
      return h("div", { className: "empty", textContent: text2 });
    }
    renderLocators(fw) {
      if (!this.sel) {
        this.body.append(this.empty("Move the mouse over any element on the page."));
        return;
      }
      const notes = [...this.sel.set.notes];
      if (this.sel.frames.length) notes.unshift("This element is inside an iframe. The code below switches into the frame first.");
      if (notes.length) this.body.append(h("div", { className: "notes" }, notes.map((n) => h("div", { textContent: n }))));
      if (this.sel.group) this.body.append(this.groupBox(fw));
      const items = this.sel.set[fw];
      if (!items.length) {
        this.body.append(this.empty("No locators found for this element."));
        return;
      }
      const bestIndex = items.findIndex((l) => l.count === 1);
      items.forEach((loc, i) => this.body.append(this.locatorRow(loc, this.sel.frames, i === bestIndex)));
    }
    groupBox(fw) {
      const g = this.sel.group;
      const kindText = {
        select: "dropdown (select)",
        radio: "radio group",
        combobox: "dropdown",
        list: "list",
        buttons: "button group"
      };
      const option = this.chosenOption ?? g.current ?? g.options[0];
      const chips = h("div", { className: "chips" });
      g.options.slice(0, 30).forEach((o) => {
        const chip = h("button", { className: `chip${o === option ? " on" : ""}`, textContent: o, title: "Use this option in the code" });
        chip.addEventListener("click", () => {
          this.chosenOption = o;
          this.render();
        });
        chips.append(chip);
      });
      if (g.options.length > 30) chips.append(h("span", { className: "hint", textContent: `+${g.options.length - 30} more` }));
      const box = h("div", { className: "group" }, [
        h("div", { className: "gtitle", textContent: `One locator for all ${g.options.length} options of this ${kindText[g.kind]}` }),
        h("div", { className: "hint", textContent: "Pick an option to see it in the code. Change the option variable to choose any other." }),
        chips
      ]);
      for (const t of optionCode(g, fw, this.prefs.lang, option, this.sel.frames)) {
        const copyBtn = h("button", { className: "copy", textContent: "Copy" });
        const codeEl = h("code", { textContent: t.code, title: "Click to copy" });
        const doCopy = () => this.copy(t.code, copyBtn);
        copyBtn.addEventListener("click", doCopy);
        codeEl.addEventListener("click", doCopy);
        box.append(h("div", { className: "meta" }, [h("span", { className: "label", textContent: t.label }), copyBtn]), codeEl);
      }
      return box;
    }
    locatorRow(loc, frames, best2) {
      const code = formatLocator(loc, this.prefs.lang, frames);
      const badges = [];
      if (best2) badges.push(h("span", { className: "badge best", textContent: "best", title: "Unique and the most stable choice" }));
      badges.push(h("span", {
        className: `badge ${loc.count === 1 ? "ok" : loc.count === 0 ? "none" : "many"}`,
        textContent: loc.count === 1 ? "unique" : `${loc.count} matches`,
        title: `Matches ${loc.count} element(s). Stability score ${loc.score}/100.`
      }));
      const copyBtn = h("button", { className: "copy", textContent: "Copy" });
      const codeEl = h("code", { textContent: code, title: "Click to copy" });
      const doCopy = () => this.copy(code, copyBtn);
      copyBtn.addEventListener("click", doCopy);
      codeEl.addEventListener("click", doCopy);
      const row = h("div", { className: "row" }, [
        h("div", { className: "meta" }, [h("span", { className: "label", textContent: loc.label }), ...badges, copyBtn]),
        codeEl
      ]);
      if (best2) row.append(h("div", { className: "why", textContent: `Why: ${whyBest(loc)}` }));
      return row;
    }
    // ---- Test locator tab
    renderTest() {
      this.body.append(
        h("div", { className: "hint", textContent: "Write your own locator in Selenium or Playwright syntax (Java, Python or JS/TS), or a plain CSS or XPath. Matches are outlined in orange on the page." }),
        this.testInput,
        this.testOut
      );
      this.runTest();
      setTimeout(() => this.testInput.focus(), 0);
    }
    runTest() {
      const input = this.testInput.value.trim();
      this.testOut.replaceChildren();
      if (!input) {
        this.agent.showMatches([]);
        return;
      }
      const res = testLocator(document, input);
      if (!res.ok) {
        this.agent.showMatches([]);
        this.testOut.append(h("div", { className: "err-text", textContent: res.error ?? "Could not read this locator." }));
        return;
      }
      const n = res.matches.length;
      this.agent.showMatches(res.matches);
      if (n) res.matches[0].scrollIntoView({ block: "nearest", inline: "nearest" });
      const verdict = n === 1 ? h("span", { className: "big ok-text", textContent: "Unique: matches exactly 1 element" }) : n === 0 ? h("span", { className: "big err-text", textContent: "No element matches" }) : h("span", { className: "big warn-text", textContent: `Not unique: matches ${n} elements` });
      this.testOut.append(
        h("div", { className: "result" }, [verdict]),
        h("div", { className: "hint", textContent: `Read as: ${res.understood}. Searched the top page only, not inside iframes.` })
      );
      if (n) {
        const list = h("div", { className: "mlist" });
        res.matches.slice(0, 10).forEach((el, i) => {
          const item = h("div", { className: "mitem", textContent: `${i + 1}. ${describe(el)}` });
          item.addEventListener("mouseenter", () => this.agent.showMatches([el]));
          item.addEventListener("mouseleave", () => this.agent.showMatches(res.matches));
          list.append(item);
        });
        if (n > 10) list.append(h("div", { className: "hint", textContent: `and ${n - 10} more` }));
        this.testOut.append(list);
      }
      const tips = lintLocator(input);
      if (tips.length) {
        this.testOut.append(h("div", { className: "sub", textContent: n ? "It works, but watch out:" : "Also:" }));
        this.testOut.append(h("ul", { className: "tips" }, tips.map((t) => h("li", { textContent: t }))));
      }
      if (n > 1) this.renderUniqueFor(res.matches);
      if (n === 0) this.renderSuggestions(input);
    }
    /** When a locator matches several elements, offer a unique one for each of the first few. */
    renderUniqueFor(matches) {
      this.testOut.append(h("div", { className: "sub", textContent: "Unique locators for these matches:" }));
      const fw = this.prefs.framework;
      for (const el of matches.slice(0, 3)) {
        const set = generateLocators(el);
        const loc = set[fw].find((l) => l.count === 1);
        if (!loc) continue;
        const row = this.locatorRow(loc, [], false);
        row.addEventListener("mouseenter", () => this.agent.showMatches([el]));
        row.addEventListener("mouseleave", () => this.agent.showMatches(matches));
        this.testOut.append(h("div", { className: "hint", textContent: describe(el) }), row);
      }
    }
    renderSuggestions(input) {
      const sugg = suggestSimilar(document, input);
      if (!sugg.length) return;
      this.testOut.append(h("div", { className: "sub", textContent: "Did you mean one of these? Working locators for similar elements:" }));
      const fw = this.prefs.framework;
      for (const s of sugg) {
        const set = generateLocators(s.element);
        const loc = set[fw].find((l) => l.count === 1) ?? set[fw][0];
        if (!loc) continue;
        const row = this.locatorRow(loc, [], false);
        row.addEventListener("mouseenter", () => this.agent.showMatches([s.element]));
        row.addEventListener("mouseleave", () => this.agent.showMatches([]));
        this.testOut.append(h("div", { className: "hint", textContent: `${describe(s.element)} (shares: ${s.reasons.slice(0, 4).join(", ")})` }), row);
      }
    }
    // ---- Page Object tab
    renderPage() {
      if (!this.sel?.pinned || !this.sel.page) {
        this.body.append(this.empty("Click a form or a section of the page to pin it. A Page Object class with every field, button and link inside it will appear here."));
        return;
      }
      const fw = this.prefs.framework;
      const code = formatPageObject(this.sel.page, fw, this.prefs.lang);
      const copyBtn = h("button", { className: "primary", textContent: "Copy class" });
      copyBtn.addEventListener("click", () => this.copy(code, copyBtn, "Copy class"));
      const fwSwitch = h("select");
      for (const f of ["selenium", "playwright"]) fwSwitch.append(h("option", { value: f, textContent: TAB_LABELS[f] }));
      fwSwitch.value = fw;
      fwSwitch.addEventListener("change", () => {
        this.prefs.framework = fwSwitch.value;
        this.save();
        this.render();
      });
      const notes = [`${this.sel.page.fields.length} elements from the pinned area, each with its best locator.`];
      if (this.sel.frames.length) notes.push("The area is inside an iframe. Switch into the frame before using this class.");
      this.body.append(
        h("div", { className: "result" }, [fwSwitch, h("span", { className: "spacer" }), copyBtn]),
        h("div", { className: "hint", textContent: notes.join(" ") }),
        h("pre", { className: "code", textContent: code })
      );
    }
    // ------------------------------------------------------------- copy
    async copy(text2, btn, label = "Copy") {
      let ok = false;
      try {
        await navigator.clipboard.writeText(text2);
        ok = true;
      } catch {
        const ta = h("textarea", { value: text2 });
        this.agent.shadow.append(ta);
        ta.select();
        ok = document.execCommand("copy");
        ta.remove();
      }
      btn.textContent = ok ? "Copied" : "Failed";
      btn.classList.toggle("done", ok);
      setTimeout(() => {
        btn.textContent = label;
        btn.classList.remove("done");
      }, 1200);
    }
  };

  // src/content/index.ts
  var justStopped = Date.now() - (window.__locatorPickerStoppedAt ?? 0) < 1500;
  if (window.__locatorPicker) {
    window.__locatorPicker.command({ cmd: "stop" });
  } else if (!justStopped) {
    const agent = new Agent();
    window.__locatorPicker = agent;
    agent.onStop = () => {
      window.__locatorPicker = null;
      window.__locatorPickerStoppedAt = Date.now();
    };
    agent.start();
    if (agent.isTop) void new Panel(agent).start();
  }
})();
