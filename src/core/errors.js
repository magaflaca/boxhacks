export class HttpError extends Error {
  constructor(status, code, message, headers) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export function fail(status, code, message, headers) {
  throw new HttpError(status, code, message, headers);
}
