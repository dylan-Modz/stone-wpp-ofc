// Formatos de mídia independentes; exclui playlists, concatenação e referências externas.
export const VIDEO_FORMATS = 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,asf,flv,mpeg,mpegts,mpegvideo,m4v,h264,hevc,ogg,gif,dv,mxf,rm,wtv,apng,ivf';

export function videoInputArgs(path) {
    const remote = /^https?:\/\//i.test(path);
    return [
        '-protocol_whitelist', remote ? 'http,https,tcp,tls' : 'file',
        '-format_whitelist', VIDEO_FORMATS,
        '-i', remote || path.startsWith('file:') ? path : 'file:' + path
    ];
}
