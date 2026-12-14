export const BOX_STYLES = `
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

export const PANEL_STYLES = `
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
