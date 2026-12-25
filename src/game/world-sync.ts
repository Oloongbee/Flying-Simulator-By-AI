/** Hands the world what it needs to follow the flight each frame. */
import { Vector3 } from "three";
import type { World } from "../core/types";
import type { CameraRig } from "./camera";
import type { Session } from "./session";

export class WorldSync {
    private readonly wind = new Vector3();
    private readonly cameraPosition = new Vector3();

    update(world: World, session: Session, rig: CameraRig, delta: number): void {
        const { state, surfaceControls, setup } = session;
        const { windDirection, windSpeed } = setup.weather;
        const radians = (windDirection * Math.PI) / 180;
        const speed = windSpeed * 0.514444;
        // Wind blows FROM windDirection.
        this.wind.set(-Math.sin(radians) * speed, 0, Math.cos(radians) * speed);
        world.update({
            cameraPosition: rig.world.getWorldPosition(this.cameraPosition),
            aircraftPosition: state.position,
            time: state.time,
            delta,
            groundWind: this.wind,
            landingLightOn:
                surfaceControls.switches.landingLight && surfaceControls.switches.battery,
            aircraftOrientation: state.orientation,
        });
    }
}
