import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { proto } from '../../Protocol/index.js';
import { decodeMessageNode, generateWAMessage, generateWAMessageContent, getAggregateVotesInPollMessage, getFormAnswers, getStickerReaction, makeNonAdminMessageCheck, makePixCode, prepareStickerPackMessage } from './index.js';
import { namedNativeFlow } from '../Socket/messages-send.js';
import { channelWireMetadata } from './stone-newsletter-media.js';

const ONE = '5511999999999@s.whatsapp.net', GROUP = '120363000000000001@g.us', CHANNEL = '120363000000000002@newsletter';
// WebP 1x1 sem animação
const WEBP = Buffer.from('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAgA0JaQAA3AA/vuUAAA=', 'base64');
const uploads = [];
const upload = async path => { uploads.push(await fs.stat(path)); return { mediaUrl: 'https://x/a', directPath: '/a' }; };
// Ida e volta pelo formato real enviado ao WhatsApp.
const wire = m => proto.Message.decode(proto.Message.encode(proto.Message.fromObject(m)).finish());
const build = async (content, jid = ONE) => wire(await generateWAMessageContent(content, { jid, upload }));
const button = m => { const b = m.interactiveMessage.nativeFlowMessage.buttons[0]; return { name: b.name, params: JSON.parse(b.buttonParamsJson) }; };

test('reação com figurinha: liga na mensagem original e é lida de volta', async () => {
    const key = { remoteJid: GROUP, id: 'ABC', fromMe: false, participant: '5511888888888:3@s.whatsapp.net' };
    const full = await generateWAMessage(GROUP, { stickerReaction: { key, sticker: WEBP } }, { userJid: ONE, upload });
    const r = getStickerReaction(wire(full.message));
    assert.deepEqual([r.key.id, r.key.remoteJid, r.key.participant], ['ABC', GROUP, '5511888888888@s.whatsapp.net']);
    assert.equal(r.sticker.mimetype, 'image/webp');
    assert.equal(getStickerReaction(await build({ sticker: WEBP })), undefined);
    await assert.rejects(build({ stickerReaction: { key, sticker: WEBP } }, CHANNEL), /conversas e grupos/);
    await assert.rejects(build({ stickerReaction: { key: { ...key, participant: undefined }, sticker: WEBP } }, GROUP), /participant/);
});

test('pacote de figurinhas com som: converte MP3, guarda no pacote e marca no EXIF', async () => {
    const mp3 = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=1', '-f', 'mp3', 'pipe:1']);
    const pack = { name: 'P', publisher: 'S', cover: await png(), packId: 'p1', stickers: [{ data: WEBP, emojis: ['😺'], audio: mp3 }] };
    const before = uploads.length;
    const sent = wire({ stickerPackMessage: await prepareStickerPackMessage(pack, { jid: ONE, upload }) }).stickerPackMessage;
    const { audio } = sent.stickers[0];
    assert.match(audio.fileName, /\.opus$/);
    assert.equal(audio.mimetype, 'audio/ogg; codecs=opus');
    assert.equal(audio.fileSha256.length, 32);
    assert.ok(uploads.length > before);
    await assert.rejects(prepareStickerPackMessage(pack, { jid: 'status@broadcast', upload }), /audio cannot be sent/);
    await assert.rejects(prepareStickerPackMessage({ ...pack, stickers: [{ data: WEBP, audio: Buffer.from('não é áudio') }] }, { jid: ONE, upload }));
    const silent = await prepareStickerPackMessage({ ...pack, stickers: [{ data: WEBP }] }, { jid: ONE, upload });
    assert.equal(silent.stickers[0].audio, undefined);
});
async function png() {
    return execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=96x96', '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', 'pipe:1']);
}

test('Pix copia e cola: campos e CRC conferidos', () => {
    const code = makePixCode({ name: 'José da Silva', key: 'a@b.com', total: 4990 });
    assert.match(code, /^000201/); assert.ok(code.includes('540549.90')); assert.ok(code.includes('Jose da Silva'));
    let crc = 0xffff;
    for (const byte of Buffer.from(code.slice(0, -4))) { crc ^= byte << 8; for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff; }
    assert.equal(code.slice(-4), crc.toString(16).toUpperCase().padStart(4, '0'));
    assert.throws(() => makePixCode({ name: 'x', key: 'y', total: 49.9 }), /whole number/);
});

test('botões de pagamento, link interno e nome do fluxo', async () => {
    const pay = await build({ interactive: { text: 'Plano', buttons: [{ type: 'review_and_pay', currency: 'BRL', methods: [{ type: 'pix_key', name: 'Loja', key: 'a@b.com', keyType: 'EMAIL' }, { type: 'boleto', digitableLine: '123' }], order: { items: [{ name: 'Mensal', amount: 1500, quantity: 2 }] } }] } });
    const p = button(pay);
    assert.equal(p.name, 'review_and_pay'); assert.equal(p.params.total_amount.value, 3000);
    assert.equal(namedNativeFlow(pay), 'order_details');
    const pix = await build({ interactive: { text: 'Pix', buttons: [{ type: 'pix_key', name: 'Loja', key: 'a@b.com', keyType: 'EMAIL' }] } });
    assert.equal(namedNativeFlow(pix), 'payment_info'); assert.equal(pix.messageContextInfo.messageSecret.length, 32);
    const ask = button(await build({ interactive: { text: 'x', buttons: [{ type: 'payment_request', text: 'Pagar', total: 100, method: { type: 'pix_key', name: 'Loja', key: 'a@b.com', keyType: 'EMAIL' } }] } }));
    assert.match(ask.params.payment_setting.pix_dynamic_code.code, /^000201/);
    const link = await build({ interactive: { text: 'x', buttons: [{ type: 'url', text: 'Abrir', url: 'https://a.com', webview: true }] } });
    assert.equal(button(link).params.webview_interaction, true); assert.equal(namedNativeFlow(link), undefined);
    const comum = button(await build({ interactive: { text: 'x', buttons: [{ type: 'url', text: 'Abrir', url: 'https://a.com' }, { text: 'Oi', id: '1' }] } }));
    assert.deepEqual(comum, { name: 'cta_url', params: { display_text: 'Abrir', url: 'https://a.com' } });
    await assert.rejects(build({ interactive: { text: 'x', buttons: [{ type: 'review_and_pay', currency: 'USD', total: 1, methods: [{ type: 'pix_key', name: 'L', key: 'k', keyType: 'EVP' }] }] } }), /BRL/);
});

test('formulário: monta as etapas e lê a resposta', async () => {
    const form = { button: 'Abrir', steps: [{ type: 'choice', id: 'plano', label: 'Plano', options: [{ id: 'm', title: 'Mensal' }] }, { type: 'text', label: 'Dados', fields: [{ id: 'nome', label: 'Nome', required: true }] }] };
    const m = await build({ interactive: { text: 'Cadastro', form } });
    assert.equal(button(m).name, 'form_message'); assert.equal(namedNativeFlow(m), 'form_message');
    const { payload } = JSON.parse(m.interactiveMessage.nativeFlowMessage.messageParamsJson);
    assert.deepEqual(payload.data.components.map(c => c.component), ['form', 'ChoicePicker', 'InputFields']);
    const reply = params => ({ key: { id: '1' }, message: { interactiveResponseMessage: { nativeFlowResponseMessage: { name: 'form_message', paramsJson: JSON.stringify(params) } } } });
    assert.deepEqual(getFormAnswers(reply({ plano: 'm', nome: 'Ana' })), { plano: 'm', nome: 'Ana' });
    assert.deepEqual(getFormAnswers(reply({ response: '{"plano":"m"}' })), { plano: 'm' });
    assert.equal(getFormAnswers({ key: {}, message: { conversation: 'oi' } }), undefined);
    await assert.rejects(build({ interactive: { text: 'x', form, buttons: [{ text: 'a' }] } }), /não aceita/);
    await assert.rejects(build({ interactive: { text: 'x', form: { button: 'a', steps: [] } } }), /1 to 3/);
});

test('quiz e enquete aberta', async () => {
    const quiz = await build({ poll: { name: '2+2', values: ['3', '4'], correctAnswer: '4' } }, CHANNEL);
    assert.equal(quiz.pollCreationMessageV3.pollType, proto.Message.PollType.QUIZ);
    assert.equal(quiz.pollCreationMessageV3.correctAnswer.optionName, '4');
    assert.equal(channelWireMetadata(quiz, '').meta.polltype, 'quiz_creation');
    const open = await build({ poll: { name: 'Qual?', values: ['a', 'b'], allowAddOption: true } }, GROUP);
    assert.equal(open.pollCreationMessageV6.allowAddOption, true);
    assert.deepEqual(getAggregateVotesInPollMessage({ message: open, pollUpdates: [] }, ONE).map(o => o.name), ['a', 'b']);
    const normal = await build({ poll: { name: 'n', values: ['a', 'b'] } }, GROUP);
    assert.ok(normal.pollCreationMessage); assert.equal(channelWireMetadata(normal, '').meta.polltype, 'creation');
    await assert.rejects(build({ poll: { name: 'q', values: ['a', 'b'], correctAnswer: 'c' } }), /uma das opções/);
});

test('aparelho que enviou a mensagem', () => {
    const device = (from, participant) => decodeMessageNode({ tag: 'message', attrs: { id: '1', from, participant, t: '1' } }, ONE, '1@lid').fullMessage.key.device;
    assert.deepEqual([device('55@s.whatsapp.net'), device('55:12@s.whatsapp.net'), device(GROUP, '77:4@lid'), device(CHANNEL)], [0, 12, 4, undefined]);
});

test('grupo só de admin: ignora quem não é admin, e na dúvida mantém', async () => {
    const meta = { announce: true, participants: [{ id: '1@lid', admin: 'admin' }, { id: '2@lid' }] };
    const check = (over = {}, m = meta) => makeNonAdminMessageCheck({ dropNonAdminMessages: true, cachedGroupMetadata: async () => m, ...over }, { getPNForLID: async () => null, getLIDForPN: async () => null }, { warn() {} });
    const msg = (participant, message = { conversation: 'oi' }) => ({ key: { remoteJid: GROUP, participant }, message });
    assert.equal(await check()(msg('2@lid')), true);
    assert.equal(await check()(msg('1:5@lid')), false);
    assert.equal(await check()(msg('2@lid', { reactionMessage: { text: '❤' } })), false);
    assert.equal(await check()(msg('9@s.whatsapp.net')), false);
    assert.equal(await check({}, null)(msg('2@lid')), false);
    assert.equal(await check({ dropNonAdminMessages: false })(msg('2@lid')), false);
    assert.equal(await check({}, { ...meta, announce: false })(msg('2@lid')), false);
});

test('base64 inválido não leva memória do processo', () => {
    for (let i = 0; i < 300; i++) Buffer.from('SEGREDO'.repeat(40)).toString();
    for (const text of ['AA==AAAAAAAAAAAAAAAAAAAAAAAA', 'QUJD====' + 'A'.repeat(0)]) {
        let bytes;
        try { bytes = proto.Message.ImageMessage.fromObject({ jpegThumbnail: text }).jpegThumbnail; } catch { continue; }
        assert.ok(!Buffer.from(bytes).includes('SEGREDO'));
    }
    const ok = proto.Message.ImageMessage.fromObject({ jpegThumbnail: Buffer.from('oi!').toString('base64') });
    assert.equal(Buffer.from(ok.jpegThumbnail).toString(), 'oi!');
});
