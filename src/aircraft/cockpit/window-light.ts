/**
 * Sky light that enters a flight deck through its windows: strongest beside the panes, weak in
 * the foot wells and under the glareshield.
 */
import { Mesh, MeshStandardMaterial, Vector2, Vector3, type Object3D } from "three";
import type { Triple } from "./geometry";
import { lightInterior } from "./interior-light";

export type Pane = [Triple, Triple, Triple, Triple];

export interface WindowLightPlan {
    panes: Pane[];
    /** Where the frame of the panes sits in the scene. */
    origin: Vector3;
    /** Rear edge of the glareshield: height and station. */
    lip: { y: number; z: number };
    floor: number;
    /** Strength of the windows, and of the light scattered inside. */
    gain: number;
    fill: number;
}

const glsl = (count: number) => /* glsl */ `
#define PANES ${count}
uniform vec3 paneCentre[PANES];
uniform vec3 paneFacing[PANES];
uniform float paneArea[PANES];
uniform vec3 deckOrigin;
uniform vec3 deckEdge;
uniform vec2 deckStrength;

float interiorSun(vec3 place) {
    return 1.0;
}

vec3 interiorLight(vec3 position, vec3 normal, vec3 even) {
    vec3 place = position - deckOrigin;
    vec3 sky = hemisphereLights[0].skyColor;
    vec3 ground = hemisphereLights[0].groundColor;
    vec3 total = vec3(0.0);
    for (int i = 0; i < PANES; i++) {
        vec3 to = paneCentre[i] - place;
        float square = dot(to, to);
        vec3 direction = to / sqrt(square);
        float leaving = max(0.0, -dot(paneFacing[i], direction));
        // Wrapped a little: a pane is wide and lights round a corner.
        float arriving = max(0.0, (dot(normal, direction) + 0.15) / 1.15);
        float share = paneArea[i] * leaving * arriving / (PI * square + paneArea[i]);
        // The glareshield stands between the windshield and everything below it.
        if (paneCentre[i].z < deckEdge.y) {
            float beyond = place.z - deckEdge.y;
            float crossing = mix(place.y, paneCentre[i].y, clamp(beyond / max(0.01, -to.z), 0.0, 1.0));
            share *= smoothstep(deckEdge.x - 0.14, deckEdge.x + 0.12, crossing);
        }
        total += mix(ground, sky, smoothstep(-0.4, 0.3, direction.y)) * share;
    }
    float height = smoothstep(deckEdge.z, deckEdge.x + 0.1, place.y);
    return total * deckStrength.x + mix(even, (sky + ground) * 0.5, 0.6) * deckStrength.y * mix(0.3, 1.0, height);
}
`;

/** Lights everything under `root` that takes light; call once the model is complete. */
export function lightThroughWindows(root: Object3D, plan: WindowLightPlan): void {
    const centres: Vector3[] = [];
    const facings: Vector3[] = [];
    const areas: number[] = [];
    const middle = new Vector3(0, plan.lip.y, plan.lip.z + 0.7);
    for (const pane of plan.panes) {
        const [a, b, c, d] = pane.map((corner) => new Vector3(...corner));
        const centre = new Vector3().add(a).add(b).add(c).add(d).multiplyScalar(0.25);
        const facing = c.sub(a).cross(d.sub(b));
        areas.push(facing.length() / 2);
        facing.normalize();
        if (facing.dot(middle.clone().sub(centre)) < 0) facing.negate();
        centres.push(centre);
        facings.push(facing);
    }
    const uniforms = {
        paneCentre: { value: centres },
        paneFacing: { value: facings },
        paneArea: { value: areas },
        deckOrigin: { value: plan.origin },
        deckEdge: { value: new Vector3(plan.lip.y, plan.lip.z, plan.floor) },
        deckStrength: { value: new Vector2(plan.gain, plan.fill) },
    };
    const code = glsl(areas.length);
    const done = new Set<MeshStandardMaterial>();
    root.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        const { material } = node;
        if (!(material instanceof MeshStandardMaterial) || done.has(material)) return;
        done.add(material);
        lightInterior(material, `windows-${areas.length}`, uniforms, code);
    });
}

/** Four corners of each glazed panel between two rows of window corners, on both sides. */
export function panesBetween(sill: Triple[], top: Triple[], count: number): Pane[] {
    return [-1, 1].flatMap((side) =>
        Array.from({ length: count }, (_, i): Pane => {
            const at = ([x, y, z]: Triple): Triple => [side * x, y, z];
            return [at(sill[i]), at(sill[i + 1]), at(top[i + 1]), at(top[i])];
        })
    );
}
