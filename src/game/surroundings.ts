/** What goes on around the player's aircraft: other traffic, the tower, and what is said. */
import type { GameAudio } from "../audio/audio";
import type { World } from "../core/types";
import { typesAt } from "../traffic/field-plan";
import { FleetView } from "../traffic/fleet-view";
import { Traffic } from "../traffic/traffic";
import type { Hud } from "../ui/hud";
import { Broadcast } from "./broadcast";
import type { CameraRig } from "./camera";
import type { Session } from "./session";

export class Surroundings {
    private readonly broadcast: Broadcast;
    private readonly fleet: FleetView;
    private traffic: Traffic | null = null;

    constructor(
        private readonly world: World,
        audio: GameAudio,
        hud: Hud
    ) {
        this.broadcast = new Broadcast(audio, hud);
        this.fleet = new FleetView(world.scene);
    }

    /** `traffic`: the player wants other aircraft and a tower. */
    reset(session: Session, traffic: boolean): void {
        this.broadcast.reset(session);
        // The winch cable lies across the airfield while gliders fly.
        const wanted = traffic && !session.glider;
        this.traffic = wanted
            ? new Traffic(session, this.world.sampler, (message) => this.broadcast.add(message))
            : null;
        const { target, departure } = session.setup;
        if (wanted) this.fleet.prepare(typesAt([target.airport, departure.airport]));
    }

    /** Aircraft shown on the map. */
    get others() {
        return this.traffic?.movers ?? [];
    }

    tick(session: Session, delta: number): void {
        this.traffic?.tick(delta);
        this.broadcast.tick(session, delta);
    }

    /** `delta` is 0 while the flight stands still. */
    draw(rig: CameraRig, delta: number): void {
        const { nightFactor } = this.world.lighting;
        this.fleet.update(this.others, rig.world.position, nightFactor, delta);
    }

    speak(rig: CameraRig, delta: number, voice: boolean): void {
        const walking = rig.view === "cabin";
        const inside = walking || rig.view === "cockpit";
        this.broadcast.update(delta, { inside, walking }, voice);
    }
}
