/**
 * Typed failures produced by the data layer and passed up through the
 * domain layer inside a `Result`.
 */
export type FailureKind =
  /** Reading or writing local storage failed. */
  | 'storage'
  /** The published content (schedule / tasks) is missing or malformed. */
  | 'content'
  /** No connection and nothing cached. */
  | 'network'
  /** Required configuration is missing or invalid. */
  | 'validation'
  /** The device cannot do what was asked (e.g. no file sharing). */
  | 'unsupported'
  | 'unexpected';

export interface Failure {
  readonly kind: FailureKind;
  readonly message: string;
}

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly failure: Failure };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });

export const err = <T = never>(kind: FailureKind, message: string): Result<T> => ({
  ok: false,
  failure: { kind, message },
});
