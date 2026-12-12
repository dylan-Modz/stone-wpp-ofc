export interface StoneSyncQueryMethods {
 /** Progresso observado nesta sessão, por fase; ausência de valor significa desconhecido. */
 getHistorySyncProgress(): Array<{syncType:number;progress?:number;chunkOrder?:number;status:'syncing'|'complete'|'paused';explicit?:boolean}>;
}
export declare function createStoneSyncQueries(socket: unknown): StoneSyncQueryMethods;
