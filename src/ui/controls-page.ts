/** The full key table. */
import { element, keycap } from "./dom";

const ROWS: [string[], string][] = [
    [["S", "W"], "拉杆抬头 / 推杆低头"],
    [["A", "D"], "左 / 右压盘"],
    [["Q", "E"], "左 / 右脚蹬（地面转向）"],
    [["↑", "↓"], "加 / 减油门（也可用翻页键）"],
    [["F", "R"], "襟翼放一档 / 收一档"],
    [["J"], "收 / 放起落架"],
    [["U"], "减速板：收起、预位、半开、全开（地面为预位）"],
    [["Y"], "按住开反推（地面）"],
    [["Z"], "自动驾驶和自动油门开关；地图上选了目的地就自动飞过去并降落"],
    [["X"], "预位进近（自动截获航道和下滑道）"],
    [["[", "]"], "自动驾驶目标航向 减 / 加"],
    [["−", "="], "目标高度 减 / 加"],
    [[";", "'"], "目标速度 减 / 加"],
    [["T", "G"], "配平低头 / 抬头"],
    [["空格"], "按住刹车"],
    [["回车"], "滑翔机：绞盘开始信号；空中脱钩（减速板 U 循环，F / R 加减）"],
    [["B"], "停机刹车"],
    [["I"], "按住启动发动机；运转时按住 1 秒停车"],
    [[",", "."], "活塞机：混合比调贫 / 调富；涡轮机：方向舵配平 左 / 右"],
    [["O"], "复飞"],
    [["K"], "主电池（大飞机连同发电机、航电一起）"],
    [["L"], "着陆灯"],
    [["C", "1", "2", "3", "4"], "切换视角：驾驶舱、尾随、塔台、飞越"],
    [
        ["5"],
        "机长离开座位到客舱走动，再按回座（A320、A380、747）；走动时 W S A D 移动，Shift 快走，X 蹲下，E 坐到空位或站起",
    ],
    [["6"], "加快时间：2、4、8 倍，再按回到正常（自动驾驶接通、离地 1500 英尺以上）"],
    [["V"], "视线回正"],
    [["M"], "鼠标驾驶盘开关（打开后按住右键转头）"],
    [["N"], "大地图：点机场或任意位置设为目的地"],
    [["H"], "显示或隐藏平视信息"],
    [["P", "Esc"], "暂停和菜单"],
    [["退格"], "重新开始本场景"],
];

export function controlsTable(): HTMLElement {
    const column = (rows: typeof ROWS) => {
        const table = element("table");
        for (const [keys, description] of rows) {
            const caps = element("td");
            for (const key of keys) caps.append(keycap(key), " ");
            table.append(element("tr", "", caps, element("td", "", description)));
        }
        return element("div", "", table);
    };
    const half = Math.ceil(ROWS.length / 2);
    const table = element("div", "columns", column(ROWS.slice(0, half)), column(ROWS.slice(half)));
    const notes = element(
        "p",
        "subtitle",
        "屏幕右下角的按钮可以关闭或打开操作提示，警告和飞行数据一直显示。" +
            "鼠标：拖动转头，滚轮缩放；驾驶舱里的油门、开关、手柄和旋钮可以直接点击、拖动或用滚轮操作。" +
            "起落架、减速板、反推和自动驾驶只在装有它们的飞机上有效。" +
            "手柄和飞行摇杆插上即可使用：按下左右摇杆为起落架和自动驾驶，方向键左右为减速板和进近，" +
            "两个扳机同时扣住为反推。"
    );
    return element("div", "", table, notes);
}
