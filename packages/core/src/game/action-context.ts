import type { Action } from './rules';

type ParticipantAction = Extract<Action, { type: 'reflect' | 'destroy' }>;

export function requiresCollisionParticipant(action: Action): action is ParticipantAction {
  return action.type === 'reflect' || action.type === 'destroy';
}
