import { Boom } from '@hapi/boom';
import { spawn } from 'child_process';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { getStream } from './messages-media.js';
// O áudio pode vir de terceiros: o FFmpeg só abre este arquivo local e só formatos de mídia comuns.
const INPUT_FORMATS = 'mp3,wav,ogg,mov,mp4,m4a,aac,flac,matroska,webm,aiff,amr';
const ffmpeg = (path, { label, channels, sampleRate, bitrate, application, maxOutputBytes, timeoutMs }) => new Promise((resolve, reject) => {
    const child = spawn(process.env.FFMPEG_PATH || 'ffmpeg', [
        '-nostdin', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe', '-format_whitelist', INPUT_FORMATS,
        '-i', `file:${path}`, '-vn', '-sn', '-dn', '-map', '0:a:0', '-map_metadata', '-1', '-ac', String(channels), '-ar', String(sampleRate),
        '-c:a', 'libopus', '-b:a', bitrate, '-application', application, '-f', 'ogg', 'pipe:1'
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = [];
    let length = 0, stderr = '', failure;
    const stop = error => { failure ||= error; child.kill('SIGKILL'); };
    const timer = setTimeout(() => stop(new Boom(`Converting the ${label} took too long`, { statusCode: 408 })), timeoutMs);
    child.stdout.on('data', chunk => {
        length += chunk.length;
        if (length > maxOutputBytes) return stop(new Boom(`The converted ${label} is too large`, { statusCode: 400 }));
        chunks.push(chunk);
    });
    child.stderr.on('data', chunk => { if (stderr.length < 2000) stderr += chunk; });
    child.on('error', error => {
        clearTimeout(timer);
        reject(error.code === 'ENOENT' ? new Boom(`FFmpeg is needed to convert the ${label}`, { statusCode: 500 }) : error);
    });
    child.on('close', code => {
        clearTimeout(timer);
        if (failure) return reject(failure);
        if (code || !length) return reject(new Boom(`The ${label} could not be read as audio`, { statusCode: 400, data: stderr.trim() }));
        resolve(Buffer.concat(chunks, length));
    });
});
const MAX_SOURCE_BYTES = 64 * 1024 * 1024;
/** Converte qualquer áudio para o formato de mensagem de voz, que toca em todo celular. */
export const convertVoiceNote = async (media, opts) => {
    const { stream } = await getStream(media, opts);
    const chunks = [];
    let length = 0;
    for await (const chunk of stream) {
        length += chunk.length;
        if (length > MAX_SOURCE_BYTES) throw new Boom('The audio to convert is larger than 64 MB', { statusCode: 400 });
        chunks.push(Buffer.from(chunk));
    }
    return encodeOpus(Buffer.concat(chunks, length), {
        label: 'voice note', channels: 1, sampleRate: 16000, bitrate: '16k', application: 'voip', maxOutputBytes: MAX_SOURCE_BYTES, timeoutMs: 600000
    });
};
export const encodeOpus = async (audio, encoding) => {
    const path = join(tmpdir(), `stone-sound-${randomUUID()}`);
    try {
        await fs.writeFile(path, audio, { mode: 0o600 });
        return await ffmpeg(path, encoding);
    } finally { await fs.unlink(path).catch(() => {}); }
};
