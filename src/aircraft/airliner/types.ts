// Shape description of an airliner; everything in body-frame metres.
import type { Vector3 } from "three";
import type { Materials } from "./materials.ts";
import type { Rig } from "./rig.ts";
import type { SheetPainter } from "./livery.ts";

/** z, half width, top y, bottom y, y of the widest point. */
export type BodyStation = [number, number, number, number, number];

/** Spanwise station of a lifting surface on the right side: x, y, leading edge z, chord. */
export type PanelStation = [number, number, number, number];

/** Vertex of a cockpit window: z and angle from the crown in degrees. */
export type WindowPoint = [number, number];

export interface WingSpec {
    /** Root first; the kink and tip follow. */
    stations: PanelStation[];
    thickness: number;
    /** Span ranges in x. */
    flaps: [number, number][];
    ailerons: [number, number][];
    slats: [number, number][];
    spoilers: [number, number];
    spoilerPanels: number;
    flapTracks: number[];
    /** Leading edge stations of the winglet, continuing from the last wing station. */
    winglet: PanelStation[];
}

export interface EngineSpec {
    /** Centres of the right-hand nacelles; mirrored to the left. */
    centres: Vector3[];
    radius: number;
    length: number;
}

export interface GearLegSpec {
    /** Index into state.wheels: 0 nose, 1 left, 2 right. */
    wheel: 0 | 1 | 2;
    pivot: Vector3;
    /** Centre of the axle (or bogie) with the aircraft at rest. */
    axle: Vector3;
    /** Rotation in radians from down to stowed, about +z ("roll") or +x ("pitch"). */
    retract: { axis: "roll" | "pitch"; angle: number };
    /** Longitudinal positions of the axles relative to the leg. */
    axles: number[];
}

export interface AirlinerConfig {
    fuselage: BodyStation[];
    /** Right-hand cockpit panes, mirrored to the left. */
    cockpitWindows: WindowPoint[][];
    /** Everything ahead of this z is hidden from the flight deck. */
    insideCut: number;
    bellyFairing: { from: number; to: number; halfWidth: number; top: number; bottom: number };
    wing: WingSpec;
    tailplane: { stations: PanelStation[]; thickness: number };
    fin: {
        /** y, leading edge z, chord. */
        root: [number, number, number];
        tip: [number, number, number];
        /** Length of the dorsal fillet ahead of the fin root. */
        fillet: number;
    };
    engines: EngineSpec;
    gear: {
        legs: GearLegSpec[];
        wheelRadius: number;
        noseWheelRadius: number;
        tyreWidth: number;
        /** Lateral distance of the wheel centres from the leg. */
        halfTrack: number;
        /** Strut compression the static geometry is drawn at. */
        staticCompression: number;
    };
    livery: {
        /** Height range covered by the side-projected fuselage texture. */
        yMin: number;
        yMax: number;
        paint: SheetPainter;
        paintFin(context: CanvasRenderingContext2D, x: ToPixel, y: ToPixel): void;
    };
    /** Degrees of flap at the first and last detent. */
    flapRange: { first: number; full: number };
    halo: number;
    /** Extra static parts of one type, such as wingtip fences. */
    details?(rig: Rig, materials: Materials): void;
}

export type ToPixel = (metres: number) => number;
