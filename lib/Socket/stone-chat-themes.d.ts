export declare const CHAT_THEME_COLORS: readonly string[];
export type StoneChatWallpaper =
    {type:'default';doodle?:boolean} |
    {type:'solid';light:string;dark:string;doodle?:boolean};
export type StoneChatTheme = {colorScheme?:string;wallpaper?:StoneChatWallpaper};
export type StoneChatThemeResult = {id:string;jid:string;serverAcknowledged:true};
export declare function buildChatThemeMessage(theme:StoneChatTheme|false,timestamp?:number): import('../../Protocol/index.js').proto.IMessage;
