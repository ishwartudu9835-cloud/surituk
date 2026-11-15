/**
 * Small polyfills pdf.js needs that older iPhones (iOS < 17.4) don't have.
 * Loaded before pdf.js on the page and inside the PDF worker.
 */
const P = Promise as any;
if (typeof P.withResolvers !== "function") {
  P.withResolvers = function <T>() {
    let resolve!: (v: T | PromiseLike<T>) => void, reject!: (e?: unknown) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  };
}
if (typeof P.try !== "function") {
  P.try = (fn: (...a: unknown[]) => unknown, ...args: unknown[]) => new Promise(r => r(fn(...args)));
}
export {};
