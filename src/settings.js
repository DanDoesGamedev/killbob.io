// Player settings, remembered per browser. Shown on the title screen and in the pause menu.
import { store } from './progress.js';

const LIST = [
  { id: 'sound', label: 'Sound', def: () => true },
  { id: 'barks', label: 'Bob talks', def: () => true },
  { id: 'motion', label: 'Shake and slow motion', def: () => !matchMedia('(prefers-reduced-motion: reduce)').matches },
];

export function createSettings() {
  const saved = store.read('settings', {});
  const on = id => saved[id] ?? LIST.find(s => s.id === id).def();
  const flip = id => { saved[id] = !on(id); store.write('settings', saved); };
  const text = (id, name = 'Bob') => `${LIST.find(s => s.id === id).label.replace('Bob', name)}: ${on(id) ? 'on' : 'off'}`;
  return { on, flip, text, ids: LIST.map(s => s.id) };
}
