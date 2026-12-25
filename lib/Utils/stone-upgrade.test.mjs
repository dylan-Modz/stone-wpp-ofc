import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { Readable } from 'node:stream';
import { inflateHistoryPayload, inflateHistoryStream } from './stone-history-safety.js';
import { videoInputArgs } from './stone-video-safety.js';
import { offerParameters, offerFallbackText, locationButton } from './stone-offers.js';
import { createGroupModerationMethods, groupModerationMetadata, groupModerationUpdate, parseGroupAdminReports } from '../Socket/stone-group-moderation.js';

test('histórico inline e em stream rejeitam expansão excessiva', async () => {
    const data = Buffer.alloc(65536, 4);
    const zipped = deflateSync(data);
    assert.deepEqual(await inflateHistoryPayload(zipped, 65536), data);
    assert.deepEqual(await inflateHistoryStream(Readable.from([zipped]), 65536), data);
    await assert.rejects(inflateHistoryPayload(zipped, 65535), { code: 'STONE_HISTORY_TOO_LARGE' });
    await assert.rejects(inflateHistoryStream(Readable.from([zipped]), 65535), { code: 'STONE_HISTORY_TOO_LARGE' });
    await assert.rejects(inflateHistoryPayload(Buffer.from('invalid'), 65536));
    await assert.rejects(inflateHistoryStream(Readable.from([Buffer.from('invalid')]), 65536));
});
test('FFmpeg só aceita protocolos e formatos explícitos', () => {
    const local = videoInputArgs('/tmp/a.mp4');
    assert.equal(local[1], 'file');
    assert.equal(local.at(-1), 'file:/tmp/a.mp4');
    assert.ok(local[3].includes('mov'));
    assert.ok(!local[3].split(',').some(s => ['hls','concat','dash','sdp'].includes(s)));
    const remote = videoInputArgs('https://example.org/a.mp4');
    assert.equal(remote[1], 'http,https,tcp,tls');
    assert.ok(!remote[1].includes('file'));
});
test('oferta nativa e solicitação por botão não dependem de alterações nos botões anteriores', () => {
    const expires = Date.now() + 86400000;
    const offer = { text: 'Promo', copyCode: 'TK-PREMIUM', expirationTime: expires };
    assert.deepEqual(JSON.parse(offerParameters(offer, '{"other":true}')), {
        other: true, limited_time_offer: { text: 'Promo', url: '', copy_code: 'TK-PREMIUM', expiration_time: expires }
    });
    assert.ok(offerFallbackText('Mensagem', offer).includes('TK-PREMIUM'));
    assert.throws(() => offerParameters({ text: 'Promo' }), /código ou link/);
    assert.throws(() => offerParameters({ ...offer, expirationTime: 0 }), /futura/);
    assert.throws(() => offerParameters({ text: 'Promo', url: 'javascript:alert(1)' }), /HTTP/);
    assert.deepEqual(locationButton('Enviar localização'), { name: 'send_location', buttonParamsJson: '{"display_text":"Enviar localização"}' });
});
test('grupos — metadados, notificações e consultas com nós reais', async () => {
    const group = { content: [{ tag: 'suspended' }, { tag: 'allow_admin_reports' }] };
    assert.deepEqual(groupModerationMetadata(group), { suspended: true, allowAdminReports: true });
    assert.deepEqual(groupModerationMetadata({}), { suspended: false, allowAdminReports: false });
    assert.deepEqual(groupModerationUpdate('unsuspended'), { suspended: false });
    assert.deepEqual(groupModerationUpdate('not_allow_admin_reports'), { allowAdminReports: false });
    assert.equal(groupModerationUpdate('unrelated'), undefined);
    const fixture = { content: [{ tag: 'reports', content: [{ tag: 'report', attrs: { message_id: 'MSG1' }, content: [
        { tag: 'reporter', attrs: { jid: '123@lid', timestamp: '12345' } }
    ] }] }] };
    assert.deepEqual(parseGroupAdminReports(fixture), [{ messageId: 'MSG1', reporters: [{ jid: '123@lid', timestamp: 12345 }] }]);
    const calls = [];
    const methods = createGroupModerationMethods(async (...args) => { calls.push(args); return fixture; });
    await methods.groupAllowAdminReports('123@g.us', true);
    await methods.groupAllowAdminReports('123@g.us', false);
    assert.equal(calls[0][2][0].tag, 'allow_admin_reports');
    assert.equal(calls[1][2][0].tag, 'not_allow_admin_reports');
    assert.deepEqual(await methods.groupFetchAdminReports('123@g.us'), parseGroupAdminReports(fixture));
    await methods.groupReportMessageToAdmins('123@g.us', 'MSG1');
    assert.equal(calls[3][2][0].content[0].attrs.message_id, 'MSG1');
    await assert.rejects(methods.groupReportMessageToAdmins('123@s.whatsapp.net', 'MSG1'), /JID/);
    await assert.rejects(methods.groupReportMessageToAdmins('123@g.us', ''), /ID/);
    const failure = createGroupModerationMethods(async () => { throw new Error('server rejected'); });
    await assert.rejects(failure.groupAllowAdminReports('123@g.us', true), /server rejected/);
});
