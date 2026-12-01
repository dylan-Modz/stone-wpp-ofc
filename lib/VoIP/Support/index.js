export { createNoopLogger } from './logger.js';
export { unpadPkcs7, writeRandomPadMax16 } from './padding.js';
// The Stone bridge consumes the exposed instance directly.
export function defineWaClientPlugin(definition) {
    return definition;
}
