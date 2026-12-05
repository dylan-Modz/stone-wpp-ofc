import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'

const blocked = new BlockList()
for (const [prefix, length] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]
]) blocked.addSubnet(prefix, length, 'ipv4')
for (const [prefix, length] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
  blocked.addSubnet(prefix, length, 'ipv6')
}
const globalIPv6 = new BlockList()
globalIPv6.addSubnet('2000::', 3, 'ipv6')

export function webhookURL(value) {
  if (value === '') return ''
  if (typeof value !== 'string' || value.length > 2048) {
    throw Object.assign(new Error('invalid_webhook_url'), { status: 400 })
  }
  let url
  try { url = new URL(value) } catch { throw Object.assign(new Error('invalid_webhook_url'), { status: 400 }) }
  const host = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '')
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || !host.includes('.') || isIP(host) ||
      host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw Object.assign(new Error('webhook_requires_public_https_hostname'), { status: 400 })
  }
  return url.href
}

export function publicAddress(address, family) {
  if (family === 4) return isIP(address) === 4 && !blocked.check(address, 'ipv4')
  return family === 6 && isIP(address) === 6 && globalIPv6.check(address, 'ipv6') && !blocked.check(address, 'ipv6')
}

export function postWebhook(target, { headers, body, signal }) {
  const url = new URL(webhookURL(target))
  // Resolve once for the request and pass one vetted address to the socket.
  // TLS still authenticates the original hostname. Redirects are never followed.
  const resolve = (hostname, options, callback) => {
    lookup(hostname, { all:true, verbatim:true }).then(addresses => {
      if (!addresses.length || addresses.some(item => !publicAddress(item.address, item.family))) {
        callback(new Error('webhook_destination_unavailable'))
        return
      }
      const selected = addresses[0]
      if (options.all) callback(null, [selected])
      else callback(null, selected.address, selected.family)
    }, callback)
  }
  return new Promise((resolveResponse, reject) => {
    const outgoing = request(url, {
      method:'POST', headers:{ ...headers, 'Content-Length':Buffer.byteLength(body) },
      signal, agent:false, lookup:resolve
    }, incoming => {
      const status = incoming.statusCode
      incoming.destroy()
      resolveResponse({ status, ok:status >= 200 && status < 300 })
    })
    outgoing.once('error', reject)
    outgoing.end(body)
  })
}
