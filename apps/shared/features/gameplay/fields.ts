import { allGameActors } from '@arcade/core';
import { gameKeys, type Action, type Actor, type Collider, type GameDefinition, type Key, type Variable, type Vector2 } from '@arcade/core';
import { element, label, numberInput, select } from '../../ui/widgets';

type Reader<T> = () => T;
type Option<T extends string> = readonly [T, string];

export class Fields {
  constructor(readonly host: HTMLElement) {}

  text(caption: string, initial: string): Reader<string> {
    const input = element('input');
    input.value = initial;
    this.host.append(label(caption, input));
    return () => input.value.trim();
  }

  number(caption: string, initial: number): Reader<number> {
    const input = numberInput(initial);
    this.host.append(label(caption, input));
    return () => input.valueAsNumber;
  }

  check(caption: string, initial: boolean): Reader<boolean> {
    const input = element('input');
    input.type = 'checkbox';
    input.checked = initial;
    this.host.append(label(caption, input));
    return () => input.checked;
  }

  choice<T extends string>(caption: string, options: readonly Option<T>[], initial: T) {
    const control = select(options, initial);
    if (!options.some(([value]) => value === initial)) {
      control.prepend(new Option(initial ? `Missing: ${initial}` : 'Choose…', initial));
    }
    control.value = initial;
    this.host.append(label(caption, control));
    return { control, read: () => control.value as T };
  }

  point(caption: string, initial: Vector2): Reader<Vector2> {
    const row = element('div', '', 'game-coordinate');
    this.host.append(row);
    const fields = new Fields(row);
    const x = fields.number(caption + ' X', initial.x);
    const y = fields.number(caption + ' Y', initial.y);
    return () => ({ x: x(), y: y() });
  }

  group(caption: string) {
    const group = element('fieldset', '', 'game-fieldset');
    const fields = element('div', '', 'game-fields');
    group.append(element('legend', caption), fields);
    this.host.append(group);
    return new Fields(fields);
  }
}

export const keyOptions = gameKeys.map((key) => [key, key] as const);
export const optionIds = (ids: readonly string[]) => ids.map((id) => [id, id] as const);
export const zero = Object.freeze({ x: 0, y: 0 });
export const movementDefault: NonNullable<Actor['movement']> = {
  speed: 260, bounds: true, keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'],
};
export function shootingDefault(prefab: string): NonNullable<Actor['shooting']> {
  return { prefab, key: 'Space', cooldown: .2, offset: { x: 0, y: -20 }, velocity: { x: 0, y: -400 } };
}
export function spawnDefault(prefab: string): NonNullable<Actor['spawn']> {
  return { prefab, interval: 1, min: zero, max: { x: 100, y: 0 }, velocity: { x: 0, y: 100 } };
}
export function layersOf(game: GameDefinition) {
  const colliders = allGameActors(game);
  return [...new Set(colliders.flatMap(({ collider }) => collider ? [collider.layer] : []))].sort();
}
export function ruleLayers(form: Fields, initial: readonly [string, string], layers: readonly string[]): Reader<readonly [string, string]> {
  const first = form.choice('First collision layer', optionIds(layers), initial[0]).read;
  const second = form.choice('Second collision layer', optionIds(layers), initial[1]).read;
  return () => [first(), second()];
}

export function movementFields(form: Fields, initial: NonNullable<Actor['movement']>, speedLabel = 'Movement speed') {
  const speed = form.number(speedLabel, initial.speed);
  const bounds = form.check('Keep in scene bounds', initial.bounds);
  const [left, right, up, down] = initial.keys;
  const keys = [['Move left', left], ['Move right', right], ['Move up', up], ['Move down', down]] as const;
  const readKeys = keys.map(([caption, key]) => form.choice(caption, keyOptions, key).read);
  return (): NonNullable<Actor['movement']> => ({
    speed: speed(), bounds: bounds(), keys: readKeys.map((read) => read()) as [Key, Key, Key, Key],
  });
}

export function shootingFields(form: Fields, initial: NonNullable<Actor['shooting']>, prefabs: readonly string[], cooldownLabel = 'Shot cooldown') {
  const key = form.choice('Fire key', keyOptions, initial.key).read;
  const prefab = form.choice('Projectile prefab', optionIds(prefabs), initial.prefab).read;
  const cooldown = form.number(cooldownLabel, initial.cooldown);
  const offset = form.point('Projectile offset', initial.offset);
  const velocity = form.point('Projectile velocity', initial.velocity);
  return (): NonNullable<Actor['shooting']> => ({ key: key(), prefab: prefab(), cooldown: cooldown(), offset: offset(), velocity: velocity() });
}

export function spawnFields(form: Fields, initial: NonNullable<Actor['spawn']>, prefabs: readonly string[], intervalLabel = 'Spawn interval') {
  const prefab = form.choice('Spawn prefab', optionIds(prefabs), initial.prefab).read;
  const interval = form.number(intervalLabel, initial.interval);
  const min = form.point('Spawn region minimum', initial.min);
  const max = form.point('Spawn region maximum', initial.max);
  const velocity = form.point('Spawn velocity', initial.velocity);
  return (): NonNullable<Actor['spawn']> => ({ prefab: prefab(), interval: interval(), min: min(), max: max(), velocity: velocity() });
}

function optional<T>(form: Fields, title: string, enabled: boolean, build: (fields: Fields) => Reader<T>) {
  const group = form.group(title);
  const toggle = element('input');
  toggle.type = 'checkbox';
  toggle.checked = enabled;
  const content = element('div', '', 'game-fields');
  content.hidden = !enabled;
  group.host.append(label('Enable ' + title.toLowerCase(), toggle), content);
  toggle.onchange = () => { content.hidden = !toggle.checked; };
  const read = build(new Fields(content));
  return () => toggle.checked ? read() : undefined;
}

export function actorFields(form: Fields, initial: Actor, prefabs: readonly string[]): Reader<Actor> {
  const bodyType = form.choice('Body type', [['dynamic', 'Dynamic'], ['kinematic', 'Kinematic'], ['static', 'Static']], initial.bodyType ?? 'dynamic').read;
  const collider = optional(form, 'Collider', initial.collider !== undefined, (fields) => {
    const current = initial.collider ?? { shape: 'box', size: { x: 32, y: 32 }, layer: 'actor', mask: [] };
    const shape = fields.choice<Collider['shape']>('Shape', [['box', 'Box'], ['circle', 'Circle']], current.shape).read;
    const size = fields.point('Collider size', current.size);
    const layer = fields.text('Collision layer', current.layer);
    const mask = fields.text('Collision mask (comma-separated)', current.mask.join(', '));
    const offset = fields.point('Collider offset', current.offset ?? zero);
    return () => ({ shape: shape(), size: size(), layer: layer(), mask: mask().split(',').map((id) => id.trim()).filter(Boolean), offset: offset() });
  });
  const velocity = optional(form, 'Velocity', initial.velocity !== undefined, (fields) => fields.point('Initial velocity', initial.velocity ?? zero));
  const gravity = optional(form, 'Gravity', initial.gravity !== undefined, (fields) => fields.number('Gravity acceleration', initial.gravity ?? 0));
  const movement = optional(form, 'Movement', initial.movement !== undefined, (fields) => movementFields(fields, initial.movement ?? movementDefault));
  const shooting = optional(form, 'Shooting', initial.shooting !== undefined, (fields) => shootingFields(fields, initial.shooting ?? shootingDefault(prefabs[0] ?? ''), prefabs));
  const spawn = optional(form, 'Timed spawn', initial.spawn !== undefined, (fields) => spawnFields(fields, initial.spawn ?? spawnDefault(prefabs[0] ?? ''), prefabs));
  return () => ({ bodyType: initial.bodyType === undefined && bodyType() === 'dynamic' ? undefined : bodyType(), collider: collider(), velocity: velocity(), gravity: gravity(), movement: movement(), shooting: shooting(), spawn: spawn() });
}

const actions: readonly Option<Action['type']>[] = [
  ['reflect', 'Reflect velocity'], ['destroy', 'Destroy participant'], ['add', 'Add to variable'],
  ['set', 'Set variable'], ['spawn', 'Spawn prefab'], ['finish', 'Finish game'],
];

function actionDefault(type: Action['type'], game: GameDefinition): Action {
  switch (type) {
    case 'reflect': return { type, target: 'a', axis: 'x' };
    case 'destroy': return { type, target: 'a' };
    case 'add': return { type, variable: Object.keys(game.variables).find((key) => typeof game.variables[key] === 'number') ?? '', value: 1 };
    case 'set': {
      const variable = Object.keys(game.variables)[0] ?? '';
      return { type, variable, value: typeof game.variables[variable] === 'boolean' ? false : 0 };
    }
    case 'spawn': return { type, prefab: Object.keys(game.prefabs)[0] ?? '', position: zero, velocity: zero };
    case 'finish': return { type };
  }
}

export function actionFields(form: Fields, initial: Action, game: GameDefinition, incrementLabel = 'Amount to add'): Reader<Action> {
  const picker = form.choice('Action type', actions, initial.type);
  const body = element('div', '', 'game-fields');
  form.host.append(body);
  let read: Reader<Action>;
  const configure = (action: Action) => {
    body.replaceChildren();
    const fields = new Fields(body);
    const targetOptions = [['a', 'First participant'], ['b', 'Second participant']] as const;
    switch (action.type) {
      case 'reflect': {
        const target = fields.choice('Participant', targetOptions, action.target).read;
        const axis = fields.choice('Reflection axis', [['x', 'Horizontal'], ['y', 'Vertical']], action.axis).read;
        read = () => ({ ...action, target: target(), axis: axis() });
        break;
      }
      case 'destroy': {
        const target = fields.choice('Participant', targetOptions, action.target).read;
        read = () => ({ ...action, target: target() });
        break;
      }
      case 'add': {
        const target = Object.keys(game.variables).filter((id) => typeof game.variables[id] === 'number');
        const variable = fields.choice('Numeric variable', optionIds(target), action.variable).read;
        const value = fields.number(incrementLabel, action.value);
        read = () => ({ ...action, variable: variable(), value: value() });
        break;
      }
      case 'set': {
        const variable = fields.choice('Variable', optionIds(Object.keys(game.variables)), action.variable);
        const field = element('div', '', 'game-fields');
        body.append(field);
        let value: Reader<Variable>;
        const configureValue = (current: Variable) => {
          field.replaceChildren();
          const fields = new Fields(field);
          value = typeof current === 'boolean' ? fields.check('New value', current) : fields.number('New value', current);
        };
        configureValue(action.value);
        variable.control.onchange = () => configureValue(typeof game.variables[variable.read()] === 'boolean' ? false : 0);
        read = () => ({ ...action, variable: variable.read(), value: value() });
        break;
      }
      case 'spawn': {
        const prefab = fields.choice('Prefab', optionIds(Object.keys(game.prefabs)), action.prefab).read;
        const position = fields.point('Spawn position', action.position);
        const velocity = fields.point('Spawn velocity', action.velocity);
        read = () => ({ ...action, prefab: prefab(), position: position(), velocity: velocity() });
        break;
      }
      case 'finish': read = () => action; break;
    }
  };
  configure(initial);
  picker.control.onchange = () => configure(actionDefault(picker.read(), game));
  return () => read();
}

export function valueFields(form: Fields, initial: Variable): Reader<Variable> {
  const kind = form.choice('Variable type', [['number', 'Number'], ['boolean', 'Boolean']], typeof initial === 'boolean' ? 'boolean' : 'number');
  const container = element('div', '', 'game-fields');
  form.host.append(container);
  let read: Reader<Variable>;
  const configure = (value: Variable) => {
    container.replaceChildren();
    const fields = new Fields(container);
    read = typeof value === 'boolean' ? fields.check('Initial value', value) : fields.number('Initial value', value);
  };
  configure(initial);
  kind.control.onchange = () => configure(kind.read() === 'boolean' ? false : 0);
  return () => read();
}
