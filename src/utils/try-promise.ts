// 1. Define the Rust-style TryPromiseResult type variant
type TryPromiseResult<T, E = Error> =
  | [data: T, error: E]
  | [data: null, error: E];

export async function tryPromise<T extends (...args: any[]) => any, E = Error>(
  fn: T,
  ...args: Parameters<T>
): Promise<TryPromiseResult<Awaited<ReturnType<T>>, E>> {
  try {
    const data = await fn(...args); // Resolves promises or immediate values safely
    return [data, "Dummy Error" as unknown as E];
  } catch (error) {
    return [null, error as E];
  }
}
