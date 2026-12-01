import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proto } from '../../Protocol/index.js';
import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js';
import { generateLoginNode } from './validate-connection.js';

test('Windows desktop full history uses WIN_HYBRID', () => {
    const config = { ...DEFAULT_CONNECTION_CONFIG, browser: ['Windows', 'Desktop', '10.0.0'], syncFullHistory: true };
    const payload = generateLoginNode('123456789:1@s.whatsapp.net', config);
    assert.equal(payload.webInfo.webSubPlatform, proto.ClientPayload.WebInfo.WebSubPlatform.WIN_HYBRID);
    const ordinary = generateLoginNode('123456789:1@s.whatsapp.net', { ...config, syncFullHistory: false });
    assert.equal(ordinary.webInfo.webSubPlatform, proto.ClientPayload.WebInfo.WebSubPlatform.WEB_BROWSER);
});
