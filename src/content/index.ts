import { Picker } from './picker';

// The background script injects this file on every toolbar click or Alt+Shift+L.
// The isolated world keeps this global between injections, so a second injection turns the picker off.
declare global {
  interface Window { __locatorPicker?: Picker | null }
}

if (window.__locatorPicker) {
  window.__locatorPicker.stop();
  window.__locatorPicker = null;
} else {
  const picker = new Picker();
  window.__locatorPicker = picker;
  const originalStop = picker.stop.bind(picker);
  picker.stop = () => {
    originalStop();
    window.__locatorPicker = null;
  };
  void picker.start();
}
