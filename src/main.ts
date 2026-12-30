/** Boot: loading screen, world generation, then the game. */
import { exposeHook } from "./game/debug";
import { Game } from "./game/game";
import { createRenderer, FlightScene } from "./game/scene";
import { loadSettings } from "./game/settings";
import { element } from "./ui/dom";
import { Menus } from "./ui/menus";
import { STYLES } from "./ui/styles";
import { createWorld } from "./world/world";

const nextPaint = () => new Promise((resolve) => setTimeout(resolve, 30));

async function boot(): Promise<void> {
    document.head.append(element("style", "", STYLES));
    const canvas = element("canvas");
    canvas.id = "view";
    const root = element("div");
    root.id = "ui";
    document.body.append(canvas, root);

    const noop = () => {};
    const loading = new Menus(loadSettings(), {
        start: noop,
        openAirline: noop,
        aircraftChanged: noop,
        resume: noop,
        restart: noop,
        quit: noop,
        settingsChanged: noop,
    });
    root.append(loading.root);
    loading.showLoading();

    // Covers WebGL context loss: the GPU state cannot be rebuilt in place.
    canvas.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        root.append(loading.root);
        loading.showMessage("显示内容丢失", "图形设备被重置。请刷新页面重新开始。");
        window.__sim?.setPaused(true);
    });

    try {
        const renderer = createRenderer(canvas);
        await nextPaint();
        const world = await createWorld(renderer, (fraction, label) =>
            loading.setProgress(fraction * 0.85, label)
        );
        loading.setProgress(0.9, "装配飞机");
        await nextPaint();
        const scene = new FlightScene(renderer, world);
        loading.root.remove();
        const game = new Game(canvas, root, scene, world);
        exposeHook(game);
    } catch (error) {
        console.error(error);
        const detail = error instanceof Error ? error.message : String(error);
        loading.showMessage("无法启动", `需要支持 WebGL2 的浏览器。${detail}`);
    }
}

void boot();
