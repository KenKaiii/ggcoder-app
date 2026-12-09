// True in development bundles (the bundler defines __DEV__); false in release builds and tests.
declare const __DEV__: boolean | undefined

export const DEV = typeof __DEV__ !== 'undefined' && __DEV__ === true
