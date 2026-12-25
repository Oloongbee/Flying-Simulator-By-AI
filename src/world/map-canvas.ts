/** North-up shaded relief chart of the island. */
import { CAUSEWAY, SHORE_ROAD } from "./harbor/plan";
import {
    AIRPORTS,
    CITY_CENTER,
    HARBOR_AIRPORT,
    HARBOR_ISLAND,
    HEIGHTMAP_SIZE,
    WORLD_EXTENT,
} from "./layout";
import { CELL_SIZE, type TerrainData } from "./terrain-data";

const LAND_STOPS: ReadonlyArray<[number, number, number, number]> = [
    [0, 196, 184, 142],
    [4, 148, 162, 104],
    [120, 128, 148, 96],
    [450, 152, 140, 100],
    [850, 140, 124, 106],
    [1120, 162, 154, 146],
    [1260, 236, 238, 240],
];

function landColour(height: number): [number, number, number] {
    let upper = 1;
    while (upper < LAND_STOPS.length - 1 && LAND_STOPS[upper][0] < height) upper++;
    const low = LAND_STOPS[upper - 1];
    const high = LAND_STOPS[upper];
    const t = Math.min(1, Math.max(0, (height - low[0]) / (high[0] - low[0])));
    return [
        low[1] + (high[1] - low[1]) * t,
        low[2] + (high[2] - low[2]) * t,
        low[3] + (high[3] - low[3]) * t,
    ];
}

export function createMapCanvas(terrain: TerrainData): HTMLCanvasElement {
    const size = HEIGHTMAP_SIZE;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) return canvas;
    const image = context.createImageData(size, size);
    const { heights, forest, urban } = terrain;
    for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
            const index = row * size + column;
            const height = heights[index];
            let colour: [number, number, number];
            if (height <= 0) {
                const deep = Math.min(1, -height / 30);
                colour = [108 - 54 * deep, 154 - 62 * deep, 176 - 50 * deep];
            } else {
                colour = landColour(height);
                const woods = forest[index] / 255;
                const town = urban[index] / 255;
                colour = [
                    colour[0] + (84 - colour[0]) * woods * 0.8 + (170 - colour[0]) * town * 0.8,
                    colour[1] + (108 - colour[1]) * woods * 0.8 + (150 - colour[1]) * town * 0.8,
                    colour[2] + (70 - colour[2]) * woods * 0.8 + (140 - colour[2]) * town * 0.8,
                ];
                // Light from the north-west.
                const east = heights[index + 1] ?? height;
                const south = heights[index + size] ?? height;
                const slope = (east - height + (south - height)) / CELL_SIZE;
                const shade = 1 + Math.max(-0.35, Math.min(0.3, slope * 0.9));
                colour = [colour[0] * shade, colour[1] * shade, colour[2] * shade];
            }
            image.data.set([colour[0], colour[1], colour[2], 255], index * 4);
        }
    }
    context.putImageData(image, 0, 0);

    const toPixel = (value: number): number => (value / WORLD_EXTENT + 0.5) * size;
    context.lineJoin = "round";
    context.lineCap = "round";
    context.strokeStyle = "#6b5744";
    context.lineWidth = 1.4;
    for (const road of [...terrain.roads, SHORE_ROAD]) {
        context.beginPath();
        for (const point of road) context.lineTo(toPixel(point.east), toPixel(point.south));
        context.stroke();
    }

    context.beginPath();
    for (const [east, south] of CAUSEWAY) context.lineTo(toPixel(east), toPixel(south));
    context.stroke();
    const { west, east, north, south } = HARBOR_ISLAND;
    const { center } = HARBOR_AIRPORT;
    context.fillStyle = "#a9a684";
    context.fillRect(
        toPixel(center.x + west),
        toPixel(center.z + north),
        ((east - west) / WORLD_EXTENT) * size,
        ((south - north) / WORLD_EXTENT) * size
    );

    context.font = "600 15px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    const label = (text: string, x: number, y: number): void => {
        context.lineWidth = 3.5;
        context.strokeStyle = "rgba(255, 252, 240, 0.9)";
        context.strokeText(text, x, y);
        context.fillStyle = "#1c2026";
        context.fillText(text, x, y);
    };
    for (const airport of AIRPORTS) {
        const [first, second] = airport.ends;
        context.strokeStyle = "#111418";
        context.lineWidth = 5;
        context.lineCap = "butt";
        context.beginPath();
        context.moveTo(toPixel(first.threshold.x), toPixel(first.threshold.z));
        context.lineTo(toPixel(second.threshold.x), toPixel(second.threshold.z));
        context.stroke();
        label(airport.name, toPixel(airport.center.x), toPixel(airport.center.z) - 20);
    }
    label("青屿城", toPixel(CITY_CENTER.east), toPixel(CITY_CENTER.south) - 24);
    return canvas;
}
