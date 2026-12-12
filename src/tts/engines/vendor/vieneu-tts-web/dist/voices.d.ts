/** The voice VieNeu-TTS reads with by default. */
export declare const DEFAULT_VOICE = "H\u1EA3i \u0110\u0103ng";
export interface VoiceInfo {
    name: string;
    /** "Nam · Bắc · Phong cách tự nhiên" */
    description: string;
    gender: 'male' | 'female' | '';
    /** "Bắc", "Trung", "Nam" */
    region: string;
}
/** The preset voices, VieNeu's featured ones first. Loads a 180 KB table the first time. */
export declare function listVoices(): Promise<VoiceInfo[]>;
