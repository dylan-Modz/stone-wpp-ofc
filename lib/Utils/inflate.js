import { createInflate, inflate } from 'node:zlib';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';

export const HISTORY_MAX_INFLATED_BYTES = 256 * 1024 * 1024;
const inflateAsync = promisify(inflate);
const sizeError = () => Object.assign(new Error('Histórico descompactado excede o limite de tamanho'), { code: 'STONE_HISTORY_TOO_LARGE', statusCode: 413 });
export async function inflateHistoryPayload(payload, limit = HISTORY_MAX_INFLATED_BYTES) {
    try { return await inflateAsync(payload, { maxOutputLength: limit }); }
    catch (error) { if (error.code === 'ERR_BUFFER_TOO_LARGE') throw sizeError(); throw error; }
}
export async function inflateHistoryStream(source, limit = HISTORY_MAX_INFLATED_BYTES) {
    const chunks = [];
    let bytes = 0;
    await pipeline(source, createInflate(), new Writable({
        write(chunk, _encoding, callback) {
            bytes += chunk.length;
            if (bytes > limit) return callback(sizeError());
            chunks.push(chunk);
            callback();
        }
    }));
    return Buffer.concat(chunks, bytes);
}
