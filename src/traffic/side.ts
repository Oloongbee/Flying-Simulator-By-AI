/** On which side of a runway other aircraft turn: the one with the lower ground. */
import type { Airport, RunwayEnd } from "../core/types";
import { patternSide, pointOnRunway } from "../game/runway";

type HeightAt = (east: number, south: number) => number;

export function calmSide(airport: Airport, end: RunwayEnd, heightAt: HeightAt): 1 | -1 {
    const highest = (side: number) => {
        let top = 0;
        for (const along of [-9000, -3600, airport.runwayLength + 4500]) {
            for (let cross = 0; cross <= 9000; cross += 500) {
                const { x, z } = pointOnRunway(end, along, side * cross, 0);
                top = Math.max(top, heightAt(x, z));
            }
        }
        return top;
    };
    const usual = patternSide({ airport, end });
    return highest(usual) <= highest(-usual) + 50 ? usual : (-usual as 1 | -1);
}
