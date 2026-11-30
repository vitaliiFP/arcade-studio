export function validId(id: string) {
  return /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(id);
}
