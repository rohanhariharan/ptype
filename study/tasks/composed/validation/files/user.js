export function validateUser(input) {
  return { ok: true, errors: [] };
}

export function createUser(input) {
  const check = validateUser(input);
  if (!check.ok) throw new Error(check.errors.join(', '));
  return { id: String(input.email).toLowerCase(), name: String(input.name).trim() };
}
