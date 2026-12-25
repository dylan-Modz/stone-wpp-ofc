import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAnimatedSticker, inspectAnimatedSticker, DEFAULT_ANIMATED_STICKER_BYTES } from './animated-sticker.js';
const exec = promisify(execFile);

test('valida fontes, limites e animações inválidas', async () => {
    await assert.rejects(createAnimatedSticker('https://example.com/video.mp4'), /local/);
    await assert.rejects(createAnimatedSticker(Buffer.from([1]), { maxDurationSeconds: 61 }), /1 e 60/);
    await assert.rejects(createAnimatedSticker(Buffer.from([1]), { maxBytes: 1 }), /maxBytes/);
    assert.throws(() => inspectAnimatedSticker(Buffer.from('RIFFXXXXWEBP')), /inválido/);
    const ctrl = new AbortController();
    ctrl.abort();
    await assert.rejects(createAnimatedSticker(Buffer.from([1]), { signal: ctrl.signal }), { name: 'AbortError' });
});

test('converte vídeo real de 60 s em WebP animado de 512 px sob 500 KiB', { timeout: 200000 }, async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), 'stone-sticker-test-'));
    try {
        const input = join(dir, 'source.mp4');
        await exec('ffmpeg', [
            '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
            '-f', 'lavfi', '-i', 'color=c=black:s=128x128:r=12:d=60',
            '-vf', "drawbox=x=10:y=10:w=30:h=30:color=blue:t=fill,drawtext=text='%{n}':x=40:y=30:fontsize=10:fontcolor=white",
            '-c:v', 'mpeg4', '-q:v', '4', input
        ], { timeout: 30000 });
        const data = await createAnimatedSticker(input);
        assert.equal(data.isAnimated, true);
        assert.equal(data.mimetype, 'image/webp');
        assert.equal(data.width, 512);
        assert.equal(data.height, 512);
        assert.ok(data.frames > 100);
        assert.ok(data.durationMs >= 59900 && data.durationMs <= 60000, String(data.durationMs));
        assert.ok(data.bytes <= DEFAULT_ANIMATED_STICKER_BYTES);
        assert.equal(data.loopCount, 0);
        assert.deepEqual(inspectAnimatedSticker(data.sticker), {
            width: data.width, height: data.height, frames: data.frames,
            durationMs: data.durationMs, loopCount: data.loopCount, bytes: data.bytes
        });
        assert.throws(() => inspectAnimatedSticker(data.sticker.subarray(0, -1)), /inválido/);
        const short = await createAnimatedSticker(await fs.readFile(input), { maxDurationSeconds: 3, fps: 10 });
        assert.ok(short.durationMs >= 2800 && short.durationMs <= 3000, String(short.durationMs));
        await assert.rejects(createAnimatedSticker(input, { maxDurationSeconds: 3, maxBytes: 1024 }), /Não foi possível manter/);
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
