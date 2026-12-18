import { mkdir, open, chmod } from 'node:fs/promises';
import { dirname } from 'node:path';
import { proto } from '../../Protocol/index.js';
import { initAuthCreds } from './auth-utils.js';
import { BufferJSON } from './generics.js';

/** Store auth credentials and Signal keys in one SQLite database (Node with node:sqlite). */
export async function useSqliteAuthState(filename) {
    if (typeof filename !== 'string' || !filename.trim() || filename === ':memory:') throw new TypeError('Informe o caminho persistente da sessão SQLite');
    let DatabaseSync;
    try { ({ DatabaseSync } = await import('node:sqlite')); }
    catch (cause) { throw new Error('Autenticação SQLite requer Node.js com node:sqlite (22.13+ recomendado)', { cause }); }
    await mkdir(dirname(filename), { recursive: true, mode: 0o700 });
    const file = await open(filename, 'a', 0o600);
    await file.close();
    await chmod(filename, 0o600);
    const db = new DatabaseSync(filename);
    let closed = false;
    const guard = () => { if (closed) throw new Error('Sessão SQLite fechada'); };
    try {
        db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS stone_auth_creds (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS stone_auth_keys (category TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(category,id))');
        const readCreds = db.prepare('SELECT value FROM stone_auth_creds WHERE id=1');
        const writeCreds = db.prepare('INSERT INTO stone_auth_creds(id,value) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value');
        const readKey = db.prepare('SELECT value FROM stone_auth_keys WHERE category=? AND id=?');
        const writeKey = db.prepare('INSERT INTO stone_auth_keys(category,id,value) VALUES (?,?,?) ON CONFLICT(category,id) DO UPDATE SET value=excluded.value');
        const deleteKey = db.prepare('DELETE FROM stone_auth_keys WHERE category=? AND id=?');
        const stringify = data => JSON.stringify(data, BufferJSON.replacer);
        const parse = value => JSON.parse(value, BufferJSON.reviver);
        const stored = readCreds.get();
        const creds = stored ? parse(stored.value) : initAuthCreds();
        if (!stored) writeCreds.run(stringify(creds));
        return {
            state: { creds, keys: {
                async get(type, ids) {
                    guard();
                    const result = Object.create(null);
                    for (const id of ids) {
                        const row = readKey.get(type,id);
                        let value = row ? parse(row.value) : null;
                        if (value && type === 'app-state-sync-key') value = proto.Message.AppStateSyncKeyData.fromObject(value);
                        result[id] = value;
                    }
                    return result;
                },
                async set(data) {
                    guard(); db.exec('BEGIN IMMEDIATE');
                    try {
                        for (const [category, values] of Object.entries(data)) for (const [id, value] of Object.entries(values ?? {})) {
                            if (value == null) deleteKey.run(category,id);
                            else writeKey.run(category,id,stringify(value));
                        }
                        db.exec('COMMIT');
                    } catch (error) { db.exec('ROLLBACK'); throw error; }
                },
                async clear() { guard(); db.exec('DELETE FROM stone_auth_keys'); }
            }},
            async saveCreds() { guard(); writeCreds.run(stringify(creds)); },
            async close() { if (!closed) { db.close(); closed = true; } }
        };
    } catch (error) { db.close(); throw error; }
}
