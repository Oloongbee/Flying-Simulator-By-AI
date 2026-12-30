/** Form rows for weather and settings. */
import type { Settings } from "../game/settings";
import { element } from "./dom";
import {
    CEILING_POSITIONS,
    ceilingIndex,
    ceilingText,
    ceilingValue,
    VISIBILITY_STEPS,
    visibilityIndex,
    visibilityText,
} from "./weather-scale";

export function select(
    label: string,
    options: [string, string][],
    value: string,
    onChange: (value: string) => void
): HTMLElement {
    const input = element("select");
    for (const [id, text] of options) {
        const option = element("option", "", text);
        option.value = id;
        input.append(option);
    }
    input.value = value;
    input.addEventListener("change", () => onChange(input.value));
    return element("label", "field", element("span", "", label), input);
}

export function difficultyField(settings: Settings, changed: () => void): HTMLElement {
    return select(
        "难度",
        [
            ["beginner", "新手：自动协调、松杆保持姿态"],
            ["standard", "标准：自动协调方向舵"],
            ["realistic", "真实：没有任何辅助"],
        ],
        settings.difficulty,
        (value) => {
            settings.difficulty = value as Settings["difficulty"];
            changed();
        }
    );
}

interface SliderSpec {
    label: string;
    min: number;
    max: number;
    step: number;
    value: number;
    format: (value: number) => string;
    onChange: (value: number) => void;
}

function slider(spec: SliderSpec): HTMLElement {
    const input = element("input");
    input.type = "range";
    input.min = String(spec.min);
    input.max = String(spec.max);
    input.step = String(spec.step);
    input.value = String(spec.value);
    const output = element("output", "", spec.format(spec.value));
    input.addEventListener("input", () => {
        output.textContent = spec.format(Number(input.value));
        spec.onChange(Number(input.value));
    });
    return element("label", "field", element("span", "", spec.label), input, output);
}

export function weatherFields(settings: Settings, changed: () => void): HTMLElement {
    const weather = settings.weather;
    const row = (
        label: string,
        key: keyof Settings["weather"],
        max: number,
        step: number,
        format: (value: number) => string
    ) =>
        slider({
            label,
            min: 0,
            max,
            step,
            value: weather[key],
            format,
            onChange: (value) => {
                weather[key] = value;
                weather.gustSpeed = Math.max(weather.gustSpeed, weather.windSpeed);
                changed();
            },
        });
    const sky = settings.sky;
    const skyRow = (spec: Omit<SliderSpec, "min" | "step">) =>
        slider({
            ...spec,
            min: 0,
            step: 1,
            onChange: (value) => {
                spec.onChange(value);
                changed();
            },
        });
    const rows = [
        row("风向", "windDirection", 350, 10, (value) => `${value} 度`),
        row("风速", "windSpeed", 25, 1, (value) => `${value} 节`),
        row("阵风", "gustSpeed", 35, 1, (value) => `${value} 节`),
        row("湍流", "turbulence", 1, 0.05, (value) => `${Math.round(value * 100)}%`),
        skyRow({
            label: "能见度",
            max: VISIBILITY_STEPS.length - 1,
            value: visibilityIndex(sky.visibility),
            format: visibilityText,
            onChange: (index) => (sky.visibility = VISIBILITY_STEPS[index]),
        }),
        skyRow({
            label: "云底",
            max: CEILING_POSITIONS,
            value: ceilingIndex(sky.ceiling),
            format: ceilingText,
            onChange: (index) => (sky.ceiling = ceilingValue(index)),
        }),
        skyRow({
            label: "雨",
            max: 20,
            value: Math.round(sky.rain * 20),
            format: (value) => `${value * 5}%`,
            onChange: (value) => (sky.rain = value / 20),
        }),
    ];
    // Three tight columns, so that the menu does not grow taller.
    const grid = element("div", "fields", ...rows);
    grid.style.gridTemplateColumns = "repeat(3, 1fr)";
    grid.style.gap = "1px 12px";
    for (const field of rows) {
        field.style.gridTemplateColumns = "3em minmax(0, 1fr) 5.4em";
        field.style.gap = "4px";
        field.style.fontSize = "12px";
        field.style.whiteSpace = "nowrap";
    }
    return grid;
}

function checkbox(label: string, value: boolean, onChange: (value: boolean) => void) {
    const input = element("input");
    input.type = "checkbox";
    input.checked = value;
    input.addEventListener("change", () => onChange(input.checked));
    const wrapper = element("span", "", input);
    return element("label", "field", element("span", "", label), wrapper);
}

export function settingsFields(settings: Settings, changed: () => void): HTMLElement {
    const percent = (value: number) => `${Math.round(value * 100)}%`;
    return element(
        "div",
        "",
        slider({
            label: "音量",
            min: 0,
            max: 1,
            step: 0.05,
            value: settings.volume,
            format: percent,
            onChange: (value) => {
                settings.volume = value;
                changed();
            },
        }),
        slider({
            label: "鼠标灵敏度",
            min: 0.3,
            max: 2,
            step: 0.1,
            value: settings.mouseSensitivity,
            format: percent,
            onChange: (value) => {
                settings.mouseSensitivity = value;
                changed();
            },
        }),
        checkbox("反转俯仰", settings.invertPitch, (value) => {
            settings.invertPitch = value;
            changed();
        }),
        checkbox("操作提示", settings.hints, (value) => {
            settings.hints = value;
            changed();
        }),
        checkbox("语音播报", settings.voiceCallouts, (value) => {
            settings.voiceCallouts = value;
            changed();
        }),
        checkbox("其他飞机", settings.traffic, (value) => {
            settings.traffic = value;
            changed();
        }),
        checkbox("进近引导框", settings.guidanceFrames, (value) => {
            settings.guidanceFrames = value;
            changed();
        }),
        select(
            "画质",
            [
                ["low", "流畅"],
                ["medium", "均衡"],
                ["high", "精细"],
            ],
            settings.quality,
            (value) => {
                settings.quality = value as Settings["quality"];
                changed();
            }
        )
    );
}
