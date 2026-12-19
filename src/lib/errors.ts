/**
 * An error whose message is safe to show the user, with the HTTP status it maps to.
 * Thrown by parsing, validation and the AI client alike, so routes need one handler.
 */
export class AppError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}
