// Error messages, SQL and driver details may contain credentials or personal data.
// Keep only bounded identifiers, never serialize arbitrary error properties.
export function safeError(error: unknown) {
  const value = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  const driver =
    value.driverError && typeof value.driverError === 'object'
      ? (value.driverError as Record<string, unknown>)
      : value;
  const identifier = (input: unknown, pattern: RegExp) =>
    typeof input === 'string' && pattern.test(input) ? input : undefined;
  return {
    type:
      identifier(
        value.name ?? value.type,
        /^(?:Error|TypeError|SyntaxError|RangeError|QueryFailedError|AppError|ZodError|AbortError|TimeoutError)$/
      ) ?? 'Error',
    code: identifier(
      driver.code,
      /^(?:[0-9A-Z]{5}|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EPIPE|ENOTFOUND|EAUTH|ESOCKET|ECONNECTION)$/
    ),
    constraint: identifier(
      driver.constraint,
      /^(?:(?:PK|FK|UQ|CHK|IDX)_[a-f0-9]{8,64}|(?:pk|fk|uq|chk|idx)_[a-z][a-z0-9_]{1,80}|image_lifecycle_attachment)$/
    )
  };
}
