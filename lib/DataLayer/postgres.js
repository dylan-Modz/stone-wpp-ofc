export async function createPostgresStore(client,{namespace='stone'}={}){
 if(!client||typeof client.query!=='function')throw TypeError('Informe um cliente ou pool PostgreSQL conectado');
 if(typeof namespace!=='string'||!namespace.trim()||namespace.length>200)throw TypeError('Namespace inválido');
 await client.query('CREATE TABLE IF NOT EXISTS stone_kv (namespace TEXT NOT NULL, key TEXT NOT NULL, value JSONB NOT NULL, PRIMARY KEY (namespace,key))');
 let closed=false;const guard=()=>{if(closed)throw Error('Stone Store está fechado')};
 return {
  async get(key){guard();const r=await client.query('SELECT value FROM stone_kv WHERE namespace=$1 AND key=$2',[namespace,String(key)]);return r.rows[0]?.value},
  async set(key,value){guard();const json=JSON.stringify(value);if(json===undefined)throw TypeError('Valor precisa ser serializável em JSON');await client.query('INSERT INTO stone_kv (namespace,key,value) VALUES ($1,$2,$3::jsonb) ON CONFLICT (namespace,key) DO UPDATE SET value=excluded.value',[namespace,String(key),json]);return true},
  async delete(key){guard();const r=await client.query('DELETE FROM stone_kv WHERE namespace=$1 AND key=$2',[namespace,String(key)]);return r.rowCount>0},
  async list(prefix=''){guard();const r=await client.query('SELECT key,value FROM stone_kv WHERE namespace=$1 AND left(key,char_length($2))=$2 ORDER BY key',[namespace,String(prefix)]);return r.rows},
  async clear(){guard();await client.query('DELETE FROM stone_kv WHERE namespace=$1',[namespace])},
  async close(){closed=true}
 };
}
