import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { WaCallManager } from './Engine/call/WaCallManager.js'
import { computeVoiceChatPhash } from './Engine/signaling/group-call.js'
import { auditStoneGroupOffer } from '../Socket/stone-voip-offer-audit.js'
import { prepareStoneVoiceChat } from '../Socket/stone-voip-group.js'
import { createStoneCalls } from '../Socket/stone-calls.js'

const GROUP = '120363000000000001@g.us'
const ME = '1000:7@lid', ANA = '2000@lid', BIA = '3000@lid'
const child = (node, tag) => node.content.find(x => x.tag === tag)
const relay = { tag: 'relay', attrs: { uuid: 'u' }, content: [
  { tag: 'token', attrs: { id: '0' }, content: new Uint8Array(16).fill(1) },
  { tag: 'key', attrs: {}, content: new Uint8Array(16).fill(2) },
  { tag: 'te2', attrs: { relay_id: '0', relay_name: 'gru1c01', token_id: '0', protocol: '0' }, content: new Uint8Array([1, 2, 3, 4, 13, 152]) }
] }
const user = (jid, state) => ({ tag: 'user', attrs: { jid, state }, content: [{ tag: 'device', attrs: { jid } }] })
const roster = (users, attrs = {}) => ({ tag: 'group_info', attrs: { media: 'audio', connected_limit: '32', ...attrs }, content: users })

function setup(query) {
  const sent = [], states = [], rooms = []
  const manager = new WaCallManager({
    mediaMode: 'remote', stores: {},
    deps: {
      authClient: { getCurrentCredentials: () => ({ meJid: '5500:7@s.whatsapp.net', meLid: ME }) },
      isMobilePrimary: () => false,
      lowLevelCoordinator: { sendNode: async n => { sent.push(n) }, query: async n => { sent.push(n); return query(n) } },
      signalDeviceSync: { syncDeviceList: async list => list.map(jid => ({ jid, deviceJids: [jid] })), queryLidsByPhoneJids: async () => [] },
      sessionResolver: { ensureSessionsBatch: async jids => jids.map(jid => ({ address: { user: jid.split('@')[0], device: 0, server: 'lid' }, session: null })) },
      signalProtocol: { decryptMessage: async () => new Uint8Array(), encryptMessagesBatch: async list => list.map(() => ({ type: 'msg', ciphertext: new Uint8Array(8) })) },
      messageDispatch: { syncSignalSession: async () => {} }
    }
  })
  manager.on('call_state', c => states.push(c.stateData.state))
  manager.on('call_voice_chat', r => rooms.push(r))
  return { manager, sent, states, rooms, tags: () => sent.map(n => n.content[0].tag) }
}
const ack = (id, attrs, content) => ({ tag: 'ack', attrs: { class: 'call', type: 'offer', from: `${id}@call`, ...attrs }, content })
const update = (id, txn, users, attrs = {}) => ({ tag: 'call', attrs: { from: `${id}@call`, id: 'u' + txn }, content: [
  { tag: 'group_update', attrs: { 'call-id': id, 'call-creator': ME, 'transaction-id': String(txn) }, content: [roster(users, { 'transaction-id': String(txn), ...attrs })] }] })

test('hash do grupo: LIDs sem dispositivo, sem repetir e em ordem', () => {
  const esperado = '1:' + createHash('sha1').update('1000@lid2000@lid3000@lid').digest().subarray(0, 6).toString('base64')
  assert.equal(computeVoiceChatPhash([BIA, ME, ANA, '1000@lid']), esperado)
})

test('abre a sala sem tocar, fica ativa quando alguém entra e sai sem derrubar os outros', async t => {
  const s = setup(); t.after(() => s.manager.destroy())
  const id = await s.manager.startVoiceChat(GROUP, [ME, ANA, BIA])
  const offer = s.sent[0].content[0]
  assert.equal(s.sent[0].attrs.to, `${id}@call`)
  assert.deepEqual([offer.attrs['group-jid'], offer.attrs.lightweight, offer.attrs['call-creator']], [GROUP, '1', ME])
  assert.deepEqual(offer.content.map(x => x.tag), ['audio', 'silence', 'net', 'group_info'])
  assert.equal(child(offer, 'silence').attrs.reason, 'vc_init')
  assert.deepEqual(child(offer, 'group_info').content.map(u => u.attrs.jid), ['1000@lid'])
  assert.equal(auditStoneGroupOffer(s.sent[0], ME).ok, true)

  await s.manager.handleCallAck(ack(id, { error: '0' }, [relay, roster([user('1000@lid', 'connected')], { rekey: '1', 'transaction-id': '1' })]))
  assert.deepEqual(s.states, ['ringing'])
  assert.ok(s.tags().includes('heartbeat'))
  assert.ok(s.manager.getCall(id).encryptionKey)

  await s.manager.handleCallGroupUpdate(update(id, 2, [user('1000@lid', 'connected'), user(ANA, 'connected')], { rekey: '1' }))
  assert.equal(s.states.at(-1), 'connecting')
  assert.equal(s.sent.filter(n => n.content[0].tag === 'enc_rekey').length, 1)
  s.manager.handleMediaEvent(id, { type: 'active' })
  assert.equal(s.states.at(-1), 'active')

  await s.manager.handleCallGroupUpdate(update(id, 3, [user('1000@lid', 'connected'), user(BIA, 'connected')], { rekey: '1' }))
  assert.equal(s.manager.getCall(id).stateData.state, 'active')
  await s.manager.leaveCall(id)
  const last = s.sent.at(-1)
  assert.deepEqual([last.attrs.to, last.content[0].tag, last.content[0].attrs.reason], [`${id}@call`, 'terminate', undefined])
})

test('recusa de verdade encerra; 0 e 207 não são recusa', async t => {
  for (const [error, state] of [['412', 'ended'], ['0', 'ringing'], ['207', 'ringing']]) {
    const s = setup(); t.after(() => s.manager.destroy())
    const id = await s.manager.startVoiceChat(GROUP, [ANA])
    await s.manager.handleCallAck(ack(id, { error }, []))
    assert.equal(s.states.at(-1), state, error)
  }
})

const announce = (id, silence) => ({ tag: 'call', attrs: { from: ANA, id: 'x' }, content: [{ tag: 'offer', attrs: { 'call-id': id, 'call-creator': ANA, 'group-jid': GROUP, lightweight: '1', joinable: '1' },
  content: [{ tag: 'audio', attrs: { enc: 'opus', rate: '16000' } }, ...(silence ? [{ tag: 'silence', attrs: { reason: silence } }] : []), roster([user(ANA, 'connected')])] }] })

test('sala aberta por outra pessoa não vira ligação, e o bot consegue entrar', async t => {
  const s = setup(n => ({ tag: 'ack', attrs: { class: 'call', type: 'lobby', id: n.attrs.id }, content: [relay, roster([user(ANA, 'connected')], { 'transaction-id': '5' })] }))
  t.after(() => s.manager.destroy())
  await s.manager.handleCallOffer(announce('SALA', 'vc_init'), ANA)
  assert.deepEqual(s.rooms, [{ callId: 'SALA', callCreator: ANA, groupJid: GROUP }])
  assert.deepEqual([s.sent.length, s.states.length], [0, 0])
  await s.manager.joinVoiceChat(s.rooms[0])
  assert.equal(s.tags()[0], 'lobby')
  const accept = s.sent.find(n => n.content[0].tag === 'accept')
  assert.equal(accept.attrs.to, 'SALA@call')
  assert.equal(s.states.at(-1), 'connecting')
})

test('sala já encerrada: erro claro e sem chamada presa', async t => {
  const s = setup(() => ({ tag: 'ack', attrs: { type: 'lobby' }, content: [] })); t.after(() => s.manager.destroy())
  await assert.rejects(s.manager.joinVoiceChat({ callId: 'SALA', callCreator: ANA, groupJid: GROUP }), /not open/)
  await s.manager.startVoiceChat(GROUP, [ANA])
})

test('membros: usa o LID de todos e recusa lista incompleta', async () => {
  const map = { '55111@s.whatsapp.net': ANA }
  let usync = 0
  const socket = (participants, size) => ({
    authState: { creds: { me: { id: '5500:7@s.whatsapp.net', lid: '1000:7@lid' } } },
    signalRepository: { lidMapping: { getLIDForPN: async p => map[p] || null } },
    getUSyncDevices: async () => { usync++; map['55222@s.whatsapp.net'] = BIA; return [] },
    groupMetadata: async () => ({ id: GROUP, size, participants })
  })
  const members = [{ id: '1000@lid' }, { id: '55111@s.whatsapp.net' }, { id: '55222@s.whatsapp.net' }]
  const r = await prepareStoneVoiceChat(socket(members, 3), GROUP)
  assert.deepEqual([r.selfLid, r.memberLids.sort(), usync], ['1000@lid', ['1000@lid', ANA, BIA], 1])
  await assert.rejects(prepareStoneVoiceChat(socket(members, 9), GROUP), /incompleta/)
  await assert.rejects(prepareStoneVoiceChat(socket([...members, { id: '55999@s.whatsapp.net' }], 4), GROUP), /todos os membros/)
  await assert.rejects(prepareStoneVoiceChat(socket([{ id: ANA }], 1), GROUP), /conta do bot/)
})

test('a Stone lembra a sala do grupo antes de o motor ligar', () => {
  const ws = new EventEmitter(), ev = new EventEmitter(), avisos = []
  const calls = createStoneCalls({ ws, ev, rejectCall: async () => {}, createCallLink: async () => {} })
  calls.on('voice_chat', r => avisos.push(r.callId))
  ws.emit('CB:call', announce('SALA', 'vc_init')); ws.emit('CB:call', announce('SALA', 'vc_wave_all'))
  assert.deepEqual(avisos, ['SALA'])
  assert.deepEqual(calls.getVoiceChat(GROUP), { groupJid: GROUP, callId: 'SALA', callCreator: ANA, joined: false })
  assert.throws(() => calls.startVoiceChat(GROUP), { code: 'STONE_CALL_MEDIA_NOT_IMPLEMENTED' })
  ws.emit('CB:call', { tag: 'call', attrs: {}, content: [{ tag: 'terminate', attrs: { 'call-id': 'SALA', reason: 'group_call_ended' } }] })
  assert.equal(calls.getVoiceChat(GROUP), null)
  calls.destroy()
})
