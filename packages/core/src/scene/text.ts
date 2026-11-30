import type { Variable } from '../game/rules';

export interface TextComponent {
  readonly type: 'text';
  readonly content: string;
  readonly fontSize: number;
  readonly color: string;
  readonly opacity: number;
  readonly align: 'left' | 'center' | 'right';
  readonly variable?: string;
}

export const defaultText: TextComponent = Object.freeze({
  type: 'text', content: 'New text', fontSize: 28, color: '#d7fff1', opacity: 1, align: 'center',
});

export type ResolvedText = Omit<TextComponent, 'variable'>;

export function resolveText(component: TextComponent, variables?: Readonly<Record<string, Variable>>): ResolvedText {
  const { variable, ...text } = component;
  if (variable === undefined || !variables || !Object.hasOwn(variables, variable)) return text;
  return { ...text, content: text.content.replaceAll('{value}', String(variables[variable])) };
}
