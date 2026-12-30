/** Everything that is said during a flight: subtitles, chimes and voices. */
import type { GameAudio } from "../audio/audio";
import type { Hud } from "../ui/hud";
import { CabinAnnouncer } from "./cabin-announcer";
import { MessageQueue, type Message } from "./messages";
import type { Session } from "./session";

/** How loud the cabin loudspeakers are behind the closed door of the flight deck. */
const THROUGH_DOOR = 0.35;

export class Broadcast {
    private readonly queue = new MessageQueue();
    private readonly cabin = new CabinAnnouncer();
    private inCabin = false;
    private inside = true;
    private voice = true;

    constructor(
        private readonly audio: GameAudio,
        private readonly hud: Hud
    ) {
        this.queue.onBegin = (message) => this.say(message);
    }

    reset(session: Session): void {
        this.queue.clear();
        this.cabin.reset(session);
        this.hud.setSubtitle(null);
    }

    add(message: Message): void {
        this.queue.add(message);
    }

    /** Once per step of the flight. */
    tick(session: Session, delta: number): void {
        const text = this.cabin.update(session, delta);
        if (text) this.queue.add({ kind: "cabin", speaker: "客舱广播", text });
    }

    /** Once per picture, in real time. */
    update(delta: number, view: { inside: boolean; walking: boolean }, voice: boolean): void {
        this.inside = view.inside;
        this.inCabin = view.walking;
        this.voice = voice;
        this.queue.update(delta);
        const { current } = this.queue;
        // Nobody hears the radio in the cabin.
        const heard = current && (current.kind === "cabin" || !view.walking);
        this.hud.setSubtitle(heard ? current : null);
    }

    private say({ kind, speech, text }: Message): void {
        const cabin = kind === "cabin";
        // The loudspeakers of the cabin cannot be heard from outside, nor the radio in the cabin.
        let level = this.inCabin ? 0 : 0.9;
        if (cabin) level = this.inCabin ? 1 : this.inside ? THROUGH_DOOR : 0;
        if (level > 0) this.audio.announce(speech ?? text, cabin, level, this.voice);
    }
}
