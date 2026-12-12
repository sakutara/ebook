export interface TokenizerJson {
    added_tokens: Array<{
        id: number;
        content: string;
    }>;
    model: {
        vocab: Record<string, number>;
        merges: Array<string[] | string>;
        unk_token: string | null;
    };
}
export declare class PhonemeTokenizer {
    private readonly vocab;
    private readonly ranks;
    private readonly special;
    private readonly specialRe;
    private readonly unk;
    private readonly bytes;
    private readonly encoder;
    private readonly cache;
    constructor(json: TokenizerJson);
    encode(text: string): number[];
    /** The split regex keeps matches and whatever lies between them. */
    private pretokenize;
    private bpe;
}
