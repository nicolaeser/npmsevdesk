export declare function expectRejectedCall<
  TMethod extends (...args: never[]) => unknown,
  const TArgs extends unknown[]
>(
  method: TMethod,
  ...args: TArgs & ([TArgs] extends [Parameters<TMethod>] ? never : unknown)
): void;
