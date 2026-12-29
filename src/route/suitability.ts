/** Which airports an aircraft can use as a destination, and why not. */
import type { AircraftClass, AircraftSpec, Airport } from "../core/types";

const CLASSES: AircraftClass[] = ["light", "turboprop", "narrowBody", "wideBody"];

/** The reason why the aircraft cannot land there, or null when it can. */
export function landingRefusal(spec: AircraftSpec, airport: Airport): string | null {
    if (airport.runwayLength < spec.minimumRunway) {
        return `跑道只有 ${airport.runwayLength} 米，${spec.name} 需要 ${spec.minimumRunway} 米`;
    }
    if (CLASSES.indexOf(spec.aircraftClass) > CLASSES.indexOf(airport.maximumClass)) {
        return `停机坪和滑行道容不下 ${spec.name}`;
    }
    return null;
}
