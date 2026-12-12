import type { SpeechEstimate } from './tts';
export interface StreamPlayerOptions {
    /** Plays through this context (default: one of its own, made by unlock()). */
    context?: AudioContext;
    /** Seconds held at least before playing starts (default 0.15). */
    minLead?: number;
    /** Told when the player starts holding audio back (true) and when it plays again (false). */
    onBuffering?: (buffering: boolean) => void;
    /**
     * Seconds of silence after which the player suspends its AudioContext, so that the device's
     * audio output powers down while nothing plays; the next piece resumes it. Default: 2 for a
     * context of its own, `false` (never) for a `context` of yours, which may play other things.
     */
    suspendAfter?: number | false;
}
export declare class StreamPlayer {
    private ctx;
    private readonly minLead;
    private readonly suspendAfter;
    private resting;
    private readonly onBuffering?;
    private readonly sources;
    private held;
    private heldSeconds;
    /** Context time at which the scheduled audio ends. */
    private until;
    private playing;
    private buffering;
    private complete;
    /** Between start() and end() or stop(): more audio is coming, the context stays awake for it. */
    private underway;
    /** performance.now() of the sentence's first piece. */
    private firstAt;
    private pieces;
    /** Seconds of the sentence received so far, and of its first piece. */
    private received;
    private first;
    /** The sentence's rate while the generation cannot have waited for the playback (see PACED_WITHIN), or 0. */
    private ownRate;
    /** The last sentence's rate (seconds of audio a second), for the next one's start. */
    private lastRate;
    private estimate;
    constructor(options?: StreamPlayerOptions);
    /** Call from a click or a key press: browsers (iOS Safari especially) start audio only on a user gesture. */
    unlock(): void;
    /** A new sentence: what was playing stops. `estimate`: its length, if known yet (or later: expect()). */
    start(estimate?: SpeechEstimate): void;
    /** The sentence's estimated length (SynthesizeOptions.onEstimate). */
    expect(estimate: SpeechEstimate): void;
    /** The sentence's next piece of audio (SynthesizeOptions.onAudio). */
    push(samples: Float32Array, sampleRate?: number): void;
    /** The sentence is complete: what is held back plays now. */
    end(): void;
    /** Stops playing and forgets the sentence. */
    stop(): void;
    /** Seconds of audio a second since the first piece (which came after the prompt was read), or 0. */
    private rate;
    /** Seconds to hold before playing on: enough for the rest to come in time at the measured rate. */
    private lead;
    private pump;
    /** The context runs again (it stood still while suspended: what was scheduled plays from now). */
    private wake;
    /**
     * Suspends the context once nothing has played for `suspendAfter` seconds; not in the middle
     * of a sentence (its next piece may be long in coming on a slow device, and would then find
     * the context asleep).
     */
    private rest;
    private setBuffering;
}
