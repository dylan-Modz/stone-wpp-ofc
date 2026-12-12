import type { WAMessage, WAMediaUpload, InteractiveButtonItem, MiscMessageGenerationOptions } from '../Types/index.js';
export interface StoneCarouselCard {
 image?: WAMediaUpload;
 video?: WAMediaUpload;
 title?: string;
 body?: string;
 text?: string;
 footer?: string;
 buttons: InteractiveButtonItem[];
}
export interface StoneMessageActions {
 /** Experimental. Enquete de texto original, com messageSecret intacto. [] retira o voto. */
 sendPollVote(original: WAMessage, selected: string[]): Promise<string>;
 /** Experimental. Evento original, com messageSecret intacto. */
 sendEventResponse(original: WAMessage, response: 'going'|'not_going'|'maybe'): Promise<string>;
 /** Experimental. A exibição depende do cliente e da conta. */
 sendCarouselMessage(jid: string, data:{text?:string;footer?:string;cards:StoneCarouselCard[]}, options?:MiscMessageGenerationOptions): Promise<WAMessage|undefined>;
}
export declare function createStoneMessageActions(socket: unknown): StoneMessageActions;
