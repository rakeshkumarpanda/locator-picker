import { Agent } from './agent';
import { Panel } from './panel';

// The background script injects this file into every frame on each toolbar click or Alt+Shift+L.
// The isolated world keeps this global between injections, so a second injection turns the picker off.
declare global {
  interface Window { __locatorPicker?: Agent | null; __locatorPickerStoppedAt?: number }
}

// A frame may get the "stop" message from its parent just before its own second injection.
// Without this guard that injection would start the picker again.
const justStopped = Date.now() - (window.__locatorPickerStoppedAt ?? 0) < 1500;

if (window.__locatorPicker) {
  // command() also tells child frames to stop, even ones the injection could not reach.
  window.__locatorPicker.command({ cmd: 'stop' });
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
