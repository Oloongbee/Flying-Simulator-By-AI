/** Fragment-shader ground colouring: farmland, meadows, woods, rock, sand, snow, towns, roads. */
export const TERRAIN_COLOR_GLSL = /* glsl */ `
uniform sampler2D reliefMap;
uniform sampler2D landMap;
uniform sampler2D noiseMap;
varying vec3 vGround;

vec3 tone(float red, float green, float blue) {
    return pow(vec3(red, green, blue) / 255.0, vec3(2.2));
}

float hash21(vec2 cell) {
    vec3 mixed = fract(vec3(cell.xyx) * vec3(0.1031, 0.1030, 0.0973));
    mixed += dot(mixed, mixed.yzx + 33.33);
    return fract((mixed.x + mixed.y) * mixed.z);
}

/** Anti-aliased line of half width w at distance d, fading to its coverage when sub-pixel. */
float lineMask(float distance, float width, float pixel) {
    return clamp((width + pixel * 0.5 - distance) / pixel, 0.0, 1.0) * min(1.0, 2.0 * width / pixel);
}

vec3 cropColour(float pick) {
    if (pick < 0.20) return tone(104.0, 122.0, 66.0);
    if (pick < 0.36) return tone(82.0, 103.0, 58.0);
    if (pick < 0.50) return tone(172.0, 154.0, 103.0);
    if (pick < 0.62) return tone(128.0, 104.0, 80.0);
    if (pick < 0.80) return tone(130.0, 136.0, 82.0);
    if (pick < 0.90) return tone(150.0, 140.0, 92.0);
    return tone(108.0, 116.0, 72.0);
}

vec3 farmland(vec2 world, vec2 bend, float pixel) {
    vec2 warped = world + bend;
    vec2 block = floor(warped / 950.0);
    float angle = (hash21(block) - 0.5) * 1.5;
    vec2 local = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * warped;
    vec2 size = vec2(150.0 + 110.0 * hash21(block + 7.0), 85.0 + 70.0 * hash21(block + 3.0));
    float row = floor(local.y / size.y);
    local.x += hash21(vec2(row, block.x + block.y * 13.0)) * size.x;
    vec2 cell = vec2(floor(local.x / size.x), row);
    float pick = hash21(cell + block * 31.0);
    vec3 colour = cropColour(pick) * (0.9 + 0.2 * hash21(cell + 19.0));

    // Furrows and tractor lines, only while they are resolvable.
    float furrowAxis = hash21(cell + 5.0) > 0.5 ? local.x : local.y;
    float furrow = sin(furrowAxis * 2.1) * (1.0 - smoothstep(0.4, 1.4, pixel));
    float tram = sin(furrowAxis * 0.42) * (1.0 - smoothstep(2.0, 7.0, pixel));
    float crop = step(0.3, pick);
    colour *= 1.0 + (furrow * 0.09 + tram * 0.05) * crop;

    vec2 inside = vec2(fract(local.x / size.x), fract(local.y / size.y)) * size;
    vec2 edges = min(inside, size - inside);
    vec2 blockInside = fract(warped / 950.0) * 950.0;
    vec2 blockEdges = min(blockInside, 950.0 - blockInside);
    float edge = min(min(edges.x, edges.y), min(blockEdges.x, blockEdges.y));
    float shrub = texture2D(noiseMap, world / 190.0).g;
    float hedge = lineMask(edge, mix(0.8, 4.5, smoothstep(0.45, 0.75, shrub)), pixel);
    return mix(colour, tone(62.0, 78.0, 47.0), hedge * 0.85);
}

vec3 groundColour(out vec3 normal) {
    vec2 world = vGround.xz;
    float height = vGround.y;
    float pixel = max(length(fwidth(world)) * 0.6, 0.02);
    float range = length(vGround - cameraPosition);
    vec2 mapUv = world / WORLD_EXTENT + 0.5;
    vec4 relief = texture2D(reliefMap, mapUv);
    vec4 land = texture2D(landMap, mapUv);

    // Detail noise at unrelated scales and rotations hides tiling.
    vec4 huge = texture2D(noiseMap, mat2(0.8, 0.6, -0.6, 0.8) * world / 5200.0);
    vec4 large = texture2D(noiseMap, mat2(0.6, -0.8, 0.8, 0.6) * world / 640.0);
    vec4 medium = texture2D(noiseMap, mat2(0.92, 0.39, -0.39, 0.92) * world / 83.0);
    vec4 fine = texture2D(noiseMap, world / 9.7);
    vec4 grain = texture2D(noiseMap, mat2(0.71, 0.71, -0.71, 0.71) * world / 1.9);

    vec2 slopeXZ = relief.rg * 2.0 - 1.0;
    // Extra relief on steep ground, finer than the heightmap.
    float steep = smoothstep(0.12, 0.5, length(slopeXZ));
    slopeXZ += (large.rg - 0.5) * 0.9 * steep + (medium.ba - 0.5) * 0.5 * steep;
    normal = normalize(vec3(slopeXZ.x, sqrt(max(1.0 - dot(relief.rg * 2.0 - 1.0, relief.rg * 2.0 - 1.0), 0.05)), slopeXZ.y));
    float slope = 1.0 - normal.y;

    vec2 bend = (vec2(huge.r, huge.g) - 0.5) * 420.0 + (vec2(large.b, large.a) - 0.5) * 9.0;
    vec3 meadow = mix(tone(108.0, 118.0, 72.0), tone(139.0, 134.0, 88.0), smoothstep(0.3, 0.75, large.r));
    meadow = mix(meadow, tone(88.0, 104.0, 62.0), smoothstep(0.45, 0.75, medium.g) * 0.7);

    float farmable = smoothstep(0.24, 0.36, huge.b + (large.g - 0.5) * 0.08)
        * (1.0 - smoothstep(90.0, 230.0, height)) * (1.0 - smoothstep(0.012, 0.035, slope));
    vec3 colour = mix(meadow, farmland(world, bend, pixel), smoothstep(0.35, 0.65, farmable));
    colour = mix(colour, mix(tone(105.0, 106.0, 76.0), tone(128.0, 116.0, 86.0), large.a), smoothstep(350.0, 850.0, height));

    // Airfields are mown in broad strips.
    float field = max(
        1.0 - smoothstep(HOME_RADIUS * 0.62, HOME_RADIUS * 0.68, length(world) + (large.r - 0.5) * 300.0),
        1.0 - smoothstep(VALLEY_RADIUS * 0.6, VALLEY_RADIUS * 0.75, length(world - VALLEY_FIELD) + (large.r - 0.5) * 160.0));
    field = max(field, 1.0 - smoothstep(1250.0, 1400.0, length((world - NORTH_FIELD) * vec2(1.0, 2.6)) + (large.r - 0.5) * 200.0));
    float mow = smoothstep(-0.3, 0.3, sin(world.y * 0.2618)) * (1.0 - smoothstep(4.0, 12.0, pixel));
    vec3 turf = mix(tone(111.0, 121.0, 74.0), tone(137.0, 134.0, 86.0), smoothstep(0.25, 0.8, medium.r * 0.6 + large.g * 0.4));
    colour = mix(colour, turf * (0.94 + 0.12 * mow), field);

    float grassy = 1.0;

    // Woods: individual crowns up close, mottled canopy far away.
    float wooded = smoothstep(0.38, 0.58, land.b + (medium.b - 0.5) * 0.55 + (large.a - 0.5) * 0.2);
    if (wooded > 0.0) {
        float crowns = texture2D(noiseMap, world / 150.0).r;
        float clumps = texture2D(noiseMap, mat2(0.8, -0.6, 0.6, 0.8) * world / 47.0).a;
        vec3 canopy = mix(tone(45.0, 63.0, 42.0), tone(78.0, 94.0, 55.0), smoothstep(0.3, 0.7, crowns));
        canopy = mix(canopy, tone(94.0, 96.0, 58.0), smoothstep(0.55, 0.8, large.b) * 0.6);
        canopy *= 0.65 + 0.7 * smoothstep(0.25, 0.75, clumps);
        colour = mix(colour, canopy, wooded);
        normal = normalize(normal + vec3(clumps - 0.5, 0.0, crowns - 0.5) * wooded * 0.9);
        grassy -= wooded * 0.7;
    }

    // Rock on steep flanks, scree with altitude.
    float rocky = smoothstep(0.17, 0.3, slope + (medium.r - 0.5) * 0.18 + smoothstep(800.0, 1250.0, height) * 0.1);
    vec3 rock = mix(tone(112.0, 104.0, 94.0), tone(152.0, 143.0, 128.0), large.g);
    rock *= 0.75 + 0.5 * medium.a;
    rock *= 0.92 + 0.16 * sin(height * 0.11 + large.r * 9.0);
    colour = mix(colour, rock, rocky);

    float snowLine = 1130.0 + (large.r - 0.5) * 260.0 + (medium.g - 0.5) * 130.0;
    float snow = smoothstep(snowLine - 40.0, snowLine + 90.0, height) * (1.0 - smoothstep(0.24, 0.42, slope));
    colour = mix(colour, tone(226.0, 231.0, 238.0), snow);

    // Beach and wet sand.
    float sand = 1.0 - smoothstep(1.3, 2.8, height + (medium.r - 0.5) * 2.0);
    vec3 sandColour = mix(tone(134.0, 118.0, 90.0), tone(196.0, 180.0, 140.0), smoothstep(0.2, 1.4, height));
    colour = mix(colour, sandColour, sand);
    colour = mix(colour, tone(84.0, 88.0, 74.0), smoothstep(0.0, -4.0, height));
    grassy *= (1.0 - rocky) * (1.0 - snow) * (1.0 - sand);

    // Towns: blocks, roofs and streets seen from the air.
    float town = smoothstep(0.08, 0.45, land.a + (medium.g - 0.5) * 0.25);
    if (town > 0.0) {
        vec2 lot = mat2(0.96, 0.28, -0.28, 0.96) * world;
        vec2 cell = floor(lot / 26.0);
        float pick = hash21(cell);
        vec3 roof = pick < 0.3 ? tone(146.0, 108.0, 92.0) : pick < 0.6 ? tone(150.0, 148.0, 142.0)
            : pick < 0.8 ? tone(112.0, 116.0, 118.0) : tone(108.0, 116.0, 82.0);
        vec2 inside = abs(fract(lot / 26.0) - 0.5) * 26.0;
        roof = mix(roof, tone(134.0, 128.0, 112.0), step(9.0, max(inside.x, inside.y)));
        vec2 street = abs(fract(lot / vec2(130.0, 104.0)) - 0.5) * vec2(130.0, 104.0);
        roof = mix(roof, tone(98.0, 99.0, 100.0), lineMask(min(vec2(65.0, 52.0).x - street.x, 52.0 - street.y), 4.0, pixel));
        vec3 average = tone(132.0, 123.0, 112.0) * (0.85 + 0.3 * medium.b);
        vec3 urban = mix(roof, average, smoothstep(4.0, 14.0, pixel));
        colour = mix(colour, urban, town * 0.92);
        grassy *= 1.0 - town;
    }

    // Country roads from the distance field.
    float roadDistance = abs(land.r * 255.0 - 128.0) / 127.0 * ROAD_RANGE;
    float nearRoad = 1.0 - step(26.0, land.g * 128.0);
    float verge = lineMask(roadDistance, 7.0, pixel) * nearRoad;
    colour = mix(colour, tone(142.0, 130.0, 104.0), verge * 0.8);
    float asphalt = lineMask(roadDistance, 4.0, pixel) * nearRoad;
    colour = mix(colour, tone(96.0, 96.0, 98.0) * (0.9 + 0.2 * fine.g), asphalt);
    grassy *= 1.0 - verge;

    // Variation from kilometres down to blades of grass.
    colour *= 0.87 + 0.26 * huge.a;
    colour *= 0.9 + 0.2 * large.b;
    float nearby = 1.0 - smoothstep(60.0, 260.0, range);
    colour *= 1.0 + (medium.r - 0.5) * 0.22 + (fine.r - 0.5) * 0.3 * (1.0 - smoothstep(250.0, 700.0, range));
    colour *= 1.0 + ((grain.g - 0.5) * 0.55 + (grain.a - 0.5) * 0.25) * nearby;
    colour = mix(colour, colour * vec3(1.18, 1.08, 0.78), smoothstep(0.55, 0.8, fine.b) * grassy * nearby * 0.7);
    return colour * relief.b;
}
`;
