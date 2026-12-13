export const STYLES = `
:host { all: initial; }
* { box-sizing: border-box; }
.box {
  position: fixed; pointer-events: none; z-index: 2147483646;
  border: 2px solid #2563eb; background: rgba(37, 99, 235, 0.12); border-radius: 2px;
  transition: all 60ms ease-out; display: none;
}
.box.pinned { border-color: #16a34a; background: rgba(22, 163, 74, 0.12); }
.tag {
  position: fixed; pointer-events: none; z-index: 2147483647; display: none;
  font: 600 11px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  background: #1e3a8a; color: #fff; padding: 2px 6px; border-radius: 3px; white-space: nowrap;
  max-width: 60vw; overflow: hidden; text-overflow: ellipsis;
}
.panel {
  position: fixed; bottom: 12px; z-index: 2147483647; width: 460px; max-width: calc(100vw - 24px);
  max-height: min(70vh, 560px); display: flex; flex-direction: column;
  font: 12px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #0f172a;
  background: #fff; border: 1px solid #cbd5e1; border-radius: 10px;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.25);
}
.panel.right { right: 12px; }
.panel.left { left: 12px; }
.head { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
.title { font-weight: 700; font-size: 13px; }
.status { color: #475569; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
select, button { font: inherit; color: inherit; }
select { border: 1px solid #cbd5e1; border-radius: 6px; padding: 2px 4px; background: #fff; }
.iconbtn { border: none; background: none; cursor: pointer; font-size: 16px; line-height: 1; padding: 2px 4px; color: #475569; }
.iconbtn:hover { color: #0f172a; }
.tabs { display: flex; gap: 4px; padding: 6px 10px 0; border-bottom: 1px solid #e2e8f0; align-items: flex-end; }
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
.el { padding: 6px 10px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #334155; background: #f8fafc; border-bottom: 1px solid #e2e8f0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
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
.foot { padding: 5px 10px; color: #64748b; border-top: 1px solid #e2e8f0; font-size: 11px; }
kbd { font: 10px ui-monospace, monospace; border: 1px solid #cbd5e1; border-bottom-width: 2px; border-radius: 4px; padding: 0 4px; background: #f8fafc; }
`;
