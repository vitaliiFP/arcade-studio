export function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}
export function button(label: string, action: () => void) {
  const node = element('button', label);
  node.type = 'button';
  node.onclick = action;
  return node;
}
export function label(text: string, input: HTMLElement) {
  const wrapper = element('label', text, 'field');
  wrapper.append(input);
  return wrapper;
}
export function select(values: readonly (readonly [string, string])[], value = '') {
  const node = element('select');
  for (const [id, title] of values) node.add(new Option(title, id, false, id === value));
  return node;
}
export function numberInput(value: number, min?: number, max?: number) {
  const node = element('input');
  node.type = 'number';
  node.step = 'any';
  node.value = String(value);
  if (min !== undefined) node.min = String(min);
  if (max !== undefined) node.max = String(max);
  return node;
}
export function collapsible(title: string) {
  const panel = element('details', '', 'tool-panel');
  const content = element('div', '', 'tool-fields');
  panel.append(element('summary', title), content);
  return { panel, content };
}
