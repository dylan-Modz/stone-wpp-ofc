export declare const MAX_ANIMATED_STICKER_DURATION = 60;
export declare const DEFAULT_ANIMATED_STICKER_BYTES: number;
export interface AnimatedStickerInfo {
    width: number;
    height: number;
    frames: number;
    durationMs: number;
    loopCount: number;
    bytes: number;
}
export interface AnimatedStickerOptions {
    maxDurationSeconds?: number;
    maxBytes?: number;
    fps?: number;
    quality?: number;
    timeoutMs?: number;
    ffmpegPath?: string;
    signal?: AbortSignal;
}
export interface AnimatedStickerResult extends AnimatedStickerInfo {
    sticker: Buffer;
    isAnimated: true;
    mimetype: 'image/webp';
}
export declare function inspectAnimatedSticker(data: Uint8Array): AnimatedStickerInfo;
export declare function createAnimatedSticker(source: Uint8Array | string, options?: AnimatedStickerOptions): Promise<AnimatedStickerResult>;
