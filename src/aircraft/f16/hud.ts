/**
 * Conformal head-up display. Attitude symbols are computed from the orientation every frame and
 * drawn as directions, so the horizon, the ladder and the flight path marker sit on the world.
 */
import { Quaternion, ShaderMaterial, Vector3, Vector4 } from "three";
import type { CockpitUpdate } from "../../core/types";
import { intText, padText, tenthText } from "../displays/kit";
import { FEET_PER_METRE } from "../displays/flight-data";
import { createPen, type Pen } from "./hud-pen";

const DEGREES = Math.PI / 180;
const TEXT = 0.0115;

/** Centre and half sizes of the field used by the fixed scales, tangent units. */
const SIDE = 0.15;
const TOP = 0.115;

export function createHud(aperture: Vector4, station: number) {
    const pen = createPen(aperture, station);
    const toBody = new Quaternion();
    const marker = new Vector3();
    const from = new Vector3();
    const to = new Vector3();
    const at = new Vector3();
    let azimuth = 0;

    /** Unit direction at (azimuth from the ladder's, elevation) in the body frame. */
    const world = (target: Vector3, turn: number, elevation: number): Vector3 => {
        const heading = azimuth + turn;
        const level = Math.cos(elevation);
        return target
            .set(Math.sin(heading) * level, Math.sin(elevation), -Math.cos(heading) * level)
            .applyQuaternion(toBody);
    };

    /** Line between two world angles, subdivided so that long arcs stay true. */
    const arc = (
        turn0: number,
        high0: number,
        turn1: number,
        high1: number,
        parts = 1,
        ceiling = TOP - 0.025
    ): void => {
        world(from, turn0, high0);
        for (let i = 1; i <= parts; i++) {
            const part = i / parts;
            world(to, turn0 + (turn1 - turn0) * part, high0 + (high1 - high0) * part);
            // Rungs stay clear of the heading scale.
            if (from.z < -0.5 && to.z < -0.5 && from.y / -from.z < ceiling) {
                pen.line(from.x / -from.z, from.y / -from.z, to.x / -to.z, to.y / -to.z);
            }
            from.copy(to);
        }
    };

    function ladder(): void {
        arc(-60 * DEGREES, 0, -2.2 * DEGREES, 0, 24, 1);
        arc(2.2 * DEGREES, 0, 60 * DEGREES, 0, 24, 1);
        for (let step = -17; step <= 17; step++) {
            if (step === 0) continue;
            const high = step * 5 * DEGREES;
            // Constant angular length, so rungs near the vertical keep their size.
            const spread = 1 / Math.max(0.09, Math.cos(high));
            const inner = 1.7 * DEGREES * spread;
            const outer = 4.6 * DEGREES * spread;
            const tick = high - Math.sign(step) * 0.7 * DEGREES;
            for (const side of [-1, 1]) {
                if (step > 0) arc(side * inner, high, side * outer, high, 2);
                else {
                    for (let dash = 0; dash < 3; dash++) {
                        const start = inner + ((outer - inner) * dash) / 2.6;
                        const end = start + (outer - inner) * 0.24;
                        arc(side * start, high, side * end, high);
                    }
                }
                arc(side * outer, high, side * outer, tick);
                world(at, side * (outer + 1.5 * DEGREES * spread), high);
                if (at.z < -0.8 && at.y / -at.z < TOP - 0.03) {
                    pen.write(intText(Math.abs(step * 5)), at.x / -at.z, at.y / -at.z, TEXT * 0.8);
                }
            }
        }
        // Zenith and nadir marks.
        for (const pole of [-1, 1]) {
            const high = pole * 89 * DEGREES;
            for (let i = 0; i < 4; i++) {
                const turn = (i * Math.PI) / 2;
                arc(turn, high, turn + Math.PI / 2, high);
            }
        }
    }

    function circle(x: number, y: number, radius: number): void {
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            const b = ((i + 1) / 12) * Math.PI * 2;
            pen.line(
                x + Math.cos(a) * radius,
                y + Math.sin(a) * radius,
                x + Math.cos(b) * radius,
                y + Math.sin(b) * radius
            );
        }
    }

    function boxed(value: string, x: number, y: number, width: number): void {
        const [left, right, high] = [x - width / 2, x + width / 2, TEXT * 0.9];
        pen.line(left, y - high, right, y - high);
        pen.line(left, y + high, right, y + high);
        pen.line(left, y - high, left, y + high);
        pen.line(right, y - high, right, y + high);
        pen.write(value, x, y, TEXT);
    }

    /** Vertical moving scale; `side` +1 puts labels on the right of the ticks. */
    function tape(value: number, side: number, step: number, label: (tick: number) => string) {
        const x = side * SIDE;
        const centre = -0.045;
        const spacing = 0.024;
        const first = Math.ceil(value / step - 3);
        for (let tick = first; tick <= first + 5; tick++) {
            const y = centre + (tick - value / step) * spacing;
            if (tick < 0 || Math.abs(y - centre) > 0.075) continue;
            const major = tick % 2 === 0;
            pen.line(x, y, x - side * (major ? 0.012 : 0.006), y);
            if (major && Math.abs(y - centre) > 0.018) {
                pen.write(label(tick * step), x + side * 0.008, y, TEXT * 0.8, -side);
            }
        }
    }

    function scales(update: CockpitUpdate): void {
        const { state } = update;
        const feet = state.altitude * FEET_PER_METRE;
        tape(state.indicatedAirspeed, -1, 10, (v) => intText(v));
        tape(feet, 1, 100, (v) => tenthText(v / 1000));
        boxed(intText(state.indicatedAirspeed), -SIDE - 0.025, -0.045, 0.046);
        boxed(intText(feet / 10) + (Math.abs(feet) < 5 ? "" : "0"), SIDE + 0.033, -0.045, 0.062);

        const heading = state.heading;
        const first = Math.ceil(heading / 5 - 3);
        for (let tick = first; tick <= first + 5; tick++) {
            const x = (tick * 5 - heading) * 0.0058;
            if (Math.abs(x) > 0.085) continue;
            const major = (tick & 1) === 0;
            pen.line(x, TOP, x, TOP + (major ? 0.009 : 0.005));
            if (major && Math.abs(x) > 0.025) {
                const shown = (((tick * 5) % 360) + 360) % 360;
                pen.write(padText(shown / 10, 2), x, TOP - 0.011, TEXT * 0.8);
            }
        }
        boxed(padText(Math.round(heading) % 360, 3), 0, TOP - 0.012, 0.044);
        pen.line(0, TOP + 0.012, -0.006, TOP + 0.022);
        pen.line(0, TOP + 0.012, 0.006, TOP + 0.022);

        pen.write("G", -SIDE - 0.035, 0.055, TEXT, -1);
        pen.write(tenthText(state.loadFactor), -SIDE - 0.022, 0.055, TEXT, -1);
        pen.write("M", -SIDE - 0.035, -0.142, TEXT, -1);
        pen.write(state.mach.toFixed(2), -SIDE - 0.022, -0.142, TEXT, -1);
        if (state.heightAboveGround < 450) {
            pen.write("R", SIDE - 0.012, -0.142, TEXT, -1);
            const radio = Math.max(0, state.heightAboveGround * FEET_PER_METRE);
            pen.write(intText(radio), SIDE + 0.055, -0.142, TEXT, 1);
        }
        const burner = state.engine.running && update.controls.throttle > 0.85;
        if (burner) pen.write("AB", -SIDE - 0.035, -0.165, TEXT, -1);
    }

    function flightPath(update: CockpitUpdate): void {
        const { state, navigation } = update;
        marker.set(0, 0, -1);
        if (state.velocity.lengthSq() > 200) {
            marker.copy(state.velocity).normalize().applyQuaternion(toBody);
        }
        let x = marker.z < -0.2 ? marker.x / -marker.z : 0;
        let y = marker.z < -0.2 ? marker.y / -marker.z : -0.3;
        const limitedX = Math.max(-0.13, Math.min(0.13, x));
        const limitedY = Math.max(-0.22, Math.min(0.09, y));
        const caged = limitedX !== x || limitedY !== y;
        x = limitedX;
        y = limitedY;
        circle(x, y, 0.009);
        pen.line(x - 0.009, y, x - 0.026, y);
        pen.line(x + 0.009, y, x + 0.026, y);
        pen.line(x, y + 0.009, x, y + 0.019);
        if (caged) {
            pen.line(x - 0.012, y - 0.012, x + 0.012, y + 0.012);
            pen.line(x - 0.012, y + 0.012, x + 0.012, y - 0.012);
        }
        // Angle of attack bracket: the marker sits at its middle at 13 degrees.
        if (state.gearPosition > 0.99) {
            const unit = Math.tan(DEGREES);
            const top = y + (state.angleOfAttack - 11) * unit;
            const bottom = top - 4 * unit;
            const left = x - 0.045;
            pen.line(left, top, left, bottom);
            pen.line(left, top, left + 0.01, top);
            pen.line(left, bottom, left + 0.01, bottom);
            pen.line(left, (top + bottom) / 2, left + 0.006, (top + bottom) / 2);
        }
        // ILS needles: they move to where the beam is.
        if (navigation.localizerValid) {
            const needle = x + navigation.localizerDeflection * 0.05;
            pen.line(needle, y - 0.05, needle, y + 0.05);
        }
        if (navigation.glideSlopeValid) {
            const needle = y + navigation.glideSlopeDeflection * 0.05;
            pen.line(x - 0.05, needle, x + 0.05, needle);
        }
    }

    return {
        meshes: pen.meshes,
        update(update: CockpitUpdate): void {
            const { state, lighting } = update;
            const visible = update.controls.switches.battery && state.busVoltage > 5;
            for (const mesh of pen.meshes) mesh.visible = visible;
            if (!visible) return;
            toBody.copy(state.orientation).invert();
            // The ladder is aligned with the flight path, or the nose when almost standing.
            const { velocity } = state;
            if (Math.hypot(velocity.x, velocity.z) > 15) {
                azimuth = Math.atan2(velocity.x, -velocity.z);
            } else {
                at.set(0, 0, -1).applyQuaternion(state.orientation);
                if (Math.hypot(at.x, at.z) > 0.1) azimuth = Math.atan2(at.x, -at.z);
            }
            const bright = 1 - lighting.nightFactor * 0.35;
            (pen.meshes[1].material as ShaderMaterial).uniforms.opacity.value = bright;
            pen.begin();
            ladder();
            scales(update);
            flightPath(update);
            waterline(pen);
            pen.end();
        },
    };
}

/** Aircraft datum: where the nose points. */
function waterline(pen: Pen): void {
    const points = [-0.022, -0.012, -0.006, 0, 0.006, 0.012, 0.022];
    const heights = [0, 0, -0.008, 0, -0.008, 0, 0];
    for (let i = 1; i < points.length; i++) {
        pen.line(points[i - 1], heights[i - 1], points[i], heights[i]);
    }
}
