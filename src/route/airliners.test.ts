import { describe, it } from "vitest";
import { expectTrip, tripsOf } from "./flight-rig";

describe("automatic airliner flights", () => {
    it.each(tripsOf("a320", "b747", "a380"))("%s flies to %s (%s), lands and stops", (id, to) => {
        expectTrip(id, to);
    });
});
