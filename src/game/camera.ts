/** Camera views: cockpit head, spring chase, tower, fly-by and the menu orbit. */
import { Euler, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { AircraftSpec, AircraftState, Airport, TerrainSampler, ViewMode } from "../core/types";
import { viewDistances } from "./view-distances";

const DEFAULT_FOV = 70;
const HOME_PITCH = -0.08;

export class CameraRig {
    view: ViewMode = "cockpit";
    /** Camera in the body frame, for the cockpit pass. */
    readonly body = new PerspectiveCamera(DEFAULT_FOV, 1, 0.02, 40);
    /** Camera in the world frame. */
    readonly world = new PerspectiveCamera(DEFAULT_FOV, 1, 0.5, 60000);
    /** Metres per second, positive while the aircraft recedes from the fly-by camera. */
    recedingSpeed = 0;
    private lookYaw = 0;
    private lookPitch = HOME_PITCH;
    private zoom = 1;
    private orbitYaw = 0;
    private orbitPitch = 0.22;
    private orbitDistance = 14;
    private recentring = false;
    private bob = 0;
    private shakeTime = 0;
    private menuAngle = 0.6;
    private needsSnap = true;
    private lastDistance = 0;
    private readonly chase = new Vector3();
    private readonly flyby = new Vector3();
    private readonly offset = new Vector3();
    private readonly look = new Quaternion();
    private readonly euler = new Euler(0, 0, 0, "YXZ");
    private distances = viewDistances(AIRCRAFT_SPECS.c172);

    setAircraft(spec: AircraftSpec): void {
        this.distances = viewDistances(spec);
        this.body.far = spec.cockpitFarPlane;
        this.body.updateProjectionMatrix();
        this.orbitDistance = this.distances.chase;
        this.needsSnap = true;
    }

    setView(view: ViewMode): void {
        const walking = view === "cabin";
        if (walking !== (this.view === "cabin")) {
            // Getting up means turning towards the door behind the seats.
            this.lookYaw = walking ? Math.PI : 0;
            this.lookPitch = HOME_PITCH;
            this.recentring = false;
        }
        this.view = view;
        this.zoom = 1;
        this.needsSnap = true;
        this.recedingSpeed = 0;
    }

    reset(): void {
        this.lookYaw = this.orbitYaw = 0;
        this.lookPitch = HOME_PITCH;
        this.orbitPitch = 0.22;
        this.orbitDistance = this.distances.chase;
        this.setView(this.view);
    }

    resize(aspect: number): void {
        this.body.aspect = this.world.aspect = aspect;
    }

    /** Direction of view in the body frame: 0 looks at the nose, positive to the left. */
    get gaze(): { yaw: number; pitch: number } {
        return { yaw: this.lookYaw, pitch: this.lookPitch };
    }

    faceForward(): void {
        this.lookYaw = 0;
        this.lookPitch = HOME_PITCH;
    }

    turnHead(angle: number): void {
        this.lookYaw += angle;
    }

    /** Mouse drag in pixels. */
    drag(dx: number, dy: number, sensitivity: number): void {
        this.recentring = false;
        const scale = 0.004 * sensitivity;
        if (this.view === "cockpit") {
            this.lookYaw = Math.max(-2.6, Math.min(2.6, this.lookYaw - dx * scale * this.zoom));
            this.lookPitch = Math.max(-1.2, Math.min(1.1, this.lookPitch - dy * scale * this.zoom));
        } else if (this.view === "cabin") {
            this.lookYaw -= dx * scale * this.zoom;
            this.lookPitch = Math.max(-1.3, Math.min(1.2, this.lookPitch - dy * scale * this.zoom));
        } else {
            this.orbitYaw -= dx * scale;
            this.orbitPitch = Math.max(-0.15, Math.min(1.35, this.orbitPitch + dy * scale));
        }
    }

    wheel(steps: number): void {
        if (this.view === "chase") {
            const { chase } = this.distances;
            const wanted = this.orbitDistance * 1.1 ** steps;
            this.orbitDistance = Math.max(chase * 0.57, Math.min(chase * 5.7, wanted));
        } else {
            this.zoom = Math.max(0.3, Math.min(1.25, this.zoom * 1.08 ** steps));
        }
    }

    recentre(): void {
        this.recentring = true;
    }

    private ease(delta: number): void {
        if (!this.recentring) return;
        const blend = 1 - Math.exp(-delta * 7);
        // On foot only the pitch is levelled; the walker keeps facing the same way.
        if (this.view !== "cabin") this.lookYaw -= this.lookYaw * blend;
        this.lookPitch += (HOME_PITCH - this.lookPitch) * blend;
        this.orbitYaw -= this.orbitYaw * blend;
        this.orbitPitch += (0.22 - this.orbitPitch) * blend;
        this.zoom += (1 - this.zoom) * blend;
        const yaw = this.view === "cabin" ? this.lookPitch - HOME_PITCH : this.lookYaw;
        if (Math.abs(yaw) + Math.abs(this.orbitYaw) < 0.002) this.recentring = false;
    }

    update(
        state: AircraftState,
        eye: Vector3,
        airport: Airport,
        terrain: TerrainSampler,
        turbulence: number,
        delta: number
    ): void {
        this.ease(delta);
        let fov = DEFAULT_FOV * this.zoom;
        if (this.view === "cockpit" || this.view === "cabin") {
            this.updateCockpit(state, eye, turbulence, delta);
        } else if (this.view === "chase") this.updateChase(state, terrain, delta);
        else {
            if (this.view === "tower") {
                const { center } = airport;
                const { tower } = this.distances;
                this.world.position.set(center.x + tower.x, center.y + tower.y, center.z + tower.z);
            } else {
                this.updateFlyby(state, terrain, delta);
            }
            this.world.lookAt(state.position);
            // Long lens: keep the aircraft a readable size from far away.
            const distance = this.world.position.distanceTo(state.position);
            fov =
                Math.max(
                    3,
                    Math.min(55, (Math.atan(this.distances.framing / distance) * 360) / Math.PI)
                ) * this.zoom;
        }
        this.setFov(this.world, fov);
        this.setFov(this.body, fov);
    }

    /** Slow orbit around the parked aircraft behind the main menu. */
    orbit(target: Vector3, delta: number): void {
        const { radius, height, aside } = this.distances.menu;
        this.menuAngle += delta * 0.07;
        this.world.position.set(
            target.x + Math.sin(this.menuAngle) * radius,
            target.y + height,
            target.z + Math.cos(this.menuAngle) * radius
        );
        // Aim left of the aircraft so it sits beside the menu sheet.
        this.offset.set(-Math.cos(this.menuAngle) * aside, 0, Math.sin(this.menuAngle) * aside);
        this.world.lookAt(this.offset.add(target));
        this.setFov(this.world, 55);
    }

    private setFov(camera: PerspectiveCamera, fov: number): void {
        camera.fov = fov;
        camera.updateProjectionMatrix();
    }

    private updateCockpit(state: AircraftState, eye: Vector3, turbulence: number, delta: number) {
        this.shakeTime += delta;
        const blend = 1 - Math.exp(-delta * 8);
        this.bob += ((1 - state.loadFactor) * 0.022 - this.bob) * blend;
        const rolling = state.onGround ? Math.min(1, state.groundSpeed / 45) * 0.35 : turbulence;
        // Hard turns shake the airframe a little as well.
        const strain = Math.max(0, state.loadFactor - 5) * 0.12;
        const shake = (state.buffet * 1.2 + rolling * 0.3 + strain) * 0.006 * this.distances.shake;
        const time = this.shakeTime;
        this.body.position.set(
            eye.x + Math.sin(time * 47) * shake,
            eye.y + Math.max(-0.05, Math.min(0.05, this.bob)) + Math.sin(time * 61) * shake,
            eye.z
        );
        this.body.quaternion.setFromEuler(this.euler.set(this.lookPitch, this.lookYaw, 0));
        this.world.position.copy(this.body.position).applyQuaternion(state.orientation);
        this.world.position.add(state.position);
        this.world.quaternion.copy(state.orientation).multiply(this.body.quaternion);
    }

    private updateChase(state: AircraftState, terrain: TerrainSampler, delta: number) {
        const yaw = (-state.heading * Math.PI) / 180 + this.orbitYaw;
        const reach = Math.cos(this.orbitPitch) * this.orbitDistance;
        this.offset.set(
            Math.sin(yaw) * reach,
            Math.sin(this.orbitPitch) * this.orbitDistance,
            Math.cos(yaw) * reach
        );
        // The offset lags, not the position, so the distance stays steady at speed.
        if (this.needsSnap) this.chase.copy(this.offset);
        else this.chase.lerp(this.offset, 1 - Math.exp(-delta * 3.5));
        this.needsSnap = false;
        this.world.position.copy(state.position).add(this.chase);
        const floor = terrain.heightAt(this.world.position.x, this.world.position.z) + 0.8;
        this.world.position.y = Math.max(this.world.position.y, floor);
        this.look.identity();
        this.world.up.set(0, 1, 0);
        this.world.lookAt(
            state.position.x,
            state.position.y + this.distances.lookUp,
            state.position.z
        );
    }

    private updateFlyby(state: AircraftState, terrain: TerrainSampler, delta: number) {
        const distance = this.flyby.distanceTo(state.position);
        const receding = delta > 0 ? (distance - this.lastDistance) / delta : 0;
        const size = this.distances.flyby;
        if (this.needsSnap || distance > 320 * size || (distance > 150 * size && receding > 5)) {
            const heading = (state.track * Math.PI) / 180;
            const lead = Math.min(220 * size, 30 * size + state.groundSpeed * 2);
            this.flyby.set(
                state.position.x + Math.sin(heading) * lead + Math.cos(heading) * 22 * size,
                state.position.y - 2,
                state.position.z - Math.cos(heading) * lead + Math.sin(heading) * 22 * size
            );
            const floor = terrain.heightAt(this.flyby.x, this.flyby.z) + 2;
            this.flyby.y = Math.max(this.flyby.y, floor);
            this.needsSnap = false;
            this.lastDistance = this.flyby.distanceTo(state.position);
            this.recedingSpeed = 0;
        } else {
            this.recedingSpeed = receding;
            this.lastDistance = distance;
        }
        this.world.position.copy(this.flyby);
    }
}
