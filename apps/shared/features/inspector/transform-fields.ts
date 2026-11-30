import type { Entity, Transform } from '@arcade/core';

export const transformFields = [
  { key: 'x', label: 'Position X', unit: 'px' },
  { key: 'y', label: 'Position Y', unit: 'px' },
  { key: 'rotation', label: 'Rotation', unit: 'deg' },
  { key: 'scaleX', label: 'Scale X', unit: '×' },
  { key: 'scaleY', label: 'Scale Y', unit: '×' },
] as const;
export type TransformField = (typeof transformFields)[number]['key'];

export function fieldValue(entity: Entity, field: TransformField) {
  const [transform] = entity.components;
  const values = {
    x: transform.position.x, y: transform.position.y, rotation: transform.rotation * 180 / Math.PI,
    scaleX: transform.scale.x, scaleY: transform.scale.y,
  };
  return String(Number(values[field].toFixed(6)));
}


export function updateTransformField(previous: Transform, field: TransformField, value: number): Transform {
  switch (field) {
    case 'x':
    case 'y': return { ...previous, position: { ...previous.position, [field]: value } };
    case 'rotation': return { ...previous, rotation: value * Math.PI / 180 };
    case 'scaleX':
    case 'scaleY': return { ...previous, scale: { ...previous.scale, [field === 'scaleX' ? 'x' : 'y']: value } };
  }
}
