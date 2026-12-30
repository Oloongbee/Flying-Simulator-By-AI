/** What the passengers do with their heads: look ahead, read, sleep, talk, look out. */
import { chance } from "./plan";

export interface Sitter {
    /** Number of the seat for the random choices. */
    seat: number;
    /** Side of the nearer windows: -1 left, 1 right. */
    side: number;
    /** 1 in a window seat, falling to 0 in the middle of a wide cabin. */
    nearWindow: number;
}

export interface CabinMood {
    /** 0 … 1 how interesting the view is: taxiing, take-off, landing. */
    view: number;
    /** 0 … 1 how many sleep. */
    sleepy: number;
}

/** Radians. Yaw is positive to the left, pitch positive upwards, roll positive to the left. */
export interface HeadPose {
    yaw: number;
    pitch: number;
    roll: number;
}

/** Seconds a passenger keeps doing one thing, and to change over. */
const SHORTEST = 5;
const TURNING = 0.9;

const spread = (seat: number, salt: number, range: number) => (chance(seat, salt) - 0.5) * range;

/** What the passenger does during one of the numbered spells. */
function posture({ seat, side, nearWindow }: Sitter, spell: number, mood: CabinMood): HeadPose {
    const salt = 20 + (spell % 997) * 1.37;
    const small = { yaw: spread(seat, salt + 0.1, 0.24), pitch: spread(seat, salt + 0.2, 0.14) };
    // Those who sleep keep sleeping, so this does not depend on the spell.
    if (chance(seat, 11) < mood.sleepy * 0.75) {
        const lean = chance(seat, 12) < 0.5 ? -1 : 1;
        return { yaw: lean * 0.2, pitch: -0.3 - chance(seat, 13) * 0.2, roll: lean * 0.24 };
    }
    const choice = chance(seat, salt);
    const lookOut = (0.12 + 0.6 * mood.view) * nearWindow;
    if (choice < lookOut) {
        const yaw = -side * (1.05 + chance(seat, salt + 0.3) * 0.3);
        return { yaw, pitch: -0.08 + small.pitch, roll: 0 };
    }
    const rest = (choice - lookOut) / (1 - lookOut);
    if (rest < 0.34) return { yaw: small.yaw * 0.5, pitch: -0.42 + small.pitch, roll: 0 };
    if (rest < 0.48) {
        const neighbour = chance(seat, salt + 0.4) < 0.5 ? -1 : 1;
        return { yaw: neighbour * 0.75, pitch: small.pitch, roll: neighbour * 0.05 };
    }
    return { ...small, roll: 0 };
}

/** The head at a moment in seconds; the same moment always gives the same pose. */
export function headPose(sitter: Sitter, time: number, mood: CabinMood): HeadPose {
    const length = SHORTEST + chance(sitter.seat, 9) * 7;
    const progress = time / length + chance(sitter.seat, 10) * 50;
    const spell = Math.floor(progress);
    const now = posture(sitter, spell, mood);
    const turned = Math.min(1, ((progress - spell) * length) / TURNING);
    if (turned === 1) return now;
    const before = posture(sitter, spell - 1, mood);
    const part = turned * turned * (3 - 2 * turned);
    return {
        yaw: before.yaw + (now.yaw - before.yaw) * part,
        pitch: before.pitch + (now.pitch - before.pitch) * part,
        roll: before.roll + (now.roll - before.roll) * part,
    };
}
