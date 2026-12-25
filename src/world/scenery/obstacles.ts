/** Spatial hash of upright oriented boxes. */
const CELL = 64;

interface Box {
    east: number;
    south: number;
    halfX: number;
    halfZ: number;
    cos: number;
    sin: number;
    bottom: number;
    top: number;
}

export class ObstacleGrid {
    private readonly cells = new Map<number, Box[]>();

    private key(column: number, row: number): number {
        return (column + 2048) * 4096 + row + 2048;
    }

    /** `yaw` follows three.js rotation.y. */
    add(
        east: number,
        south: number,
        width: number,
        depth: number,
        yaw: number,
        bottom: number,
        top: number
    ): void {
        const box: Box = {
            east,
            south,
            halfX: width / 2,
            halfZ: depth / 2,
            cos: Math.cos(yaw),
            sin: Math.sin(yaw),
            bottom,
            top,
        };
        const reach = Math.hypot(box.halfX, box.halfZ);
        const lastColumn = Math.floor((east + reach) / CELL);
        const lastRow = Math.floor((south + reach) / CELL);
        for (let column = Math.floor((east - reach) / CELL); column <= lastColumn; column++) {
            for (let row = Math.floor((south - reach) / CELL); row <= lastRow; row++) {
                const key = this.key(column, row);
                const list = this.cells.get(key);
                if (list) {
                    list.push(box);
                } else {
                    this.cells.set(key, [box]);
                }
            }
        }
    }

    contains(east: number, up: number, south: number): boolean {
        const list = this.cells.get(this.key(Math.floor(east / CELL), Math.floor(south / CELL)));
        if (!list) {
            return false;
        }
        for (const box of list) {
            if (up < box.bottom || up > box.top) {
                continue;
            }
            const dx = east - box.east;
            const dz = south - box.south;
            const localX = dx * box.cos - dz * box.sin;
            const localZ = dx * box.sin + dz * box.cos;
            if (Math.abs(localX) <= box.halfX && Math.abs(localZ) <= box.halfZ) {
                return true;
            }
        }
        return false;
    }
}
