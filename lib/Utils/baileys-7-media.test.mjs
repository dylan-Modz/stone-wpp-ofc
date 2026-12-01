import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { downloadContentFromMessage } from './messages-media.js';

const directPath = '/v/t62.15575-24/example.enc?ccb=11-4';

test('media downloads resolve placeholder, valid and explicit hosts', async (t) => {
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url) => {
        calls.push(String(url));
        throw new Error('stop before network');
    });
    const cases = [
        [{ url: 'https://a.whatsapp.net' + directPath }, {}, 'mmg.whatsapp.net'],
        [{ url: 'https://media-cdn-1.cdn.whatsapp.net' + directPath }, {}, 'media-cdn-1.cdn.whatsapp.net'],
        [{}, {}, 'mmg.whatsapp.net'],
        [{ url: 'https://a.whatsapp.net' + directPath }, { host: 'media-cdn-2.cdn.whatsapp.net' }, 'media-cdn-2.cdn.whatsapp.net']
    ];
    for (const type of ['sticker', 'audio', 'image']) {
        for (const [message, opts, host] of cases) {
            await assert.rejects(downloadContentFromMessage({ mediaKey: randomBytes(32), directPath, ...message }, type, opts), /stop before network/);
            assert.equal(calls.pop(), 'https://' + host + directPath);
        }
    }
});
