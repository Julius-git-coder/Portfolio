export class InvalidModelOutputError extends Error {}

export class ModelNotConfiguredError extends Error {}

export class ModelUnavailableError extends Error {
  constructor(
    message: string,
    readonly providerStatus?: number,
    readonly providerCode?: string,
  ) {
    super(message);
  }
}
