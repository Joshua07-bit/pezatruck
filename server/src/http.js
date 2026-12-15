export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** Check a request against a zod schema, or stop with a readable message. */
export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) throw new HttpError(400, result.error.issues[0].message);
  return result.data;
}

export function idParam(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new HttpError(404, 'Not found.');
  return id;
}
