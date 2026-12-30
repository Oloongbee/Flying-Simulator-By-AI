/** Visual language: aviation placards and instrument faces. */
export const STYLES = `
:root { --ink: #0c0e0f; --panel: #141718; --line: #34393a; --text: #ece6d8; --dim: #9a968a;
    --amber: #f2a93b; --green: #7fc97f; --red: #e5604d; }
* { box-sizing: border-box; margin: 0; }
html, body { width: 100%; height: 100%; overflow: hidden; background: var(--ink); color: var(--text);
    font: 14px/1.5 system-ui, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; }
canvas#view { display: block; width: 100%; height: 100%; touch-action: none; }
#ui { position: fixed; inset: 0; pointer-events: none; font-variant-numeric: tabular-nums;
    user-select: none; }
#ui [hidden] { display: none !important; }
kbd { display: inline-block; min-width: 1.8em; padding: 0 6px; border: 1px solid var(--line);
    border-bottom-width: 3px; border-radius: 4px; background: var(--ink); color: var(--text);
    font: inherit; font-size: 12px; text-align: center; }
.white { position: fixed; inset: 0; background: #e8ebee; opacity: 0; }
.screen { position: fixed; inset: 0; pointer-events: auto; overflow: auto; display: flex;
    padding: 24px; }
.screen.dim { background: rgba(8, 9, 10, .78); }
.sheet { margin: auto; width: min(960px, 100%); background: var(--panel); border: 1px solid var(--line);
    border-radius: 6px; padding: 20px 24px; }
.sheet.narrow { width: min(440px, 100%); }
.main .sheet { margin: auto auto auto 0; width: min(660px, 100%); padding: 14px 20px;
    background: rgba(16, 19, 20, .95); }
h1 { font-size: 28px; font-weight: 700; letter-spacing: .08em; }
h2 { font-size: 20px; margin-bottom: 12px; letter-spacing: .06em; }
h3 { font-size: 12px; color: var(--amber); font-weight: 600; margin: 14px 0 6px;
    border-bottom: 1px solid var(--line); padding-bottom: 3px; letter-spacing: .14em; }
.subtitle { color: var(--dim); }
.main h3 { margin-top: 9px; }
.cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.cards.aircraft .card { display: flex; flex-direction: column; gap: 2px; padding: 6px 9px; }
.card.selected { border-color: var(--amber); border-left-color: var(--amber); background: #221b0e; }
.card small { display: block; color: var(--text); font-size: 11px; line-height: 1.45; }
.card em { color: var(--amber); font-style: normal; font-size: 11px; }
.note { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); padding: 10px 22px;
    background: var(--panel); border: 1px solid var(--amber); border-radius: 4px; }
.coach .autoflight { color: var(--green); font-size: 12px; }
.coach .pace { color: var(--amber); font-weight: 600; width: max-content; margin: 0 auto 4px; }
.gauge.alert b { color: var(--red); }
.button, .card, select { font: inherit; color: var(--text); background: var(--ink);
    border: 1px solid var(--line); border-radius: 4px; padding: 7px 14px; cursor: pointer; }
.card { text-align: left; border-left: 3px solid var(--line); padding: 7px 12px; }
.card strong { display: block; font-size: 15px; }
.card span { color: var(--dim); font-size: 12px; }
.card:hover, .card:focus-visible, .button:hover { border-color: var(--amber); }
.button.primary { background: var(--amber); border-color: var(--amber); color: #1a1204; font-weight: 700; }
:focus-visible { outline: 2px solid var(--amber); outline-offset: 2px; }
.row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.fields { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px 18px; }
.field { display: grid; grid-template-columns: 5.5em 1fr 4.5em; align-items: center; gap: 8px; }
.field select { grid-column: 2 / 4; padding: 3px 8px; }
.field output { text-align: right; color: var(--amber); }
.field input { width: 100%; accent-color: var(--amber); }
table { width: 100%; border-collapse: collapse; }
td { padding: 4px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
td.value { text-align: right; color: var(--amber); font-size: 16px; white-space: nowrap; }
.grade { font-size: 34px; color: var(--amber); font-weight: 700; }
.grade.bad { color: var(--red); }
.columns { display: grid; grid-template-columns: 1fr 1fr; gap: 0 24px; }
table + .subtitle { margin: 10px 0 4px; }
.money { font-size: 24px; color: var(--amber); font-weight: 700; }
.cards.jobs { grid-template-columns: repeat(2, 1fr); }
.cards.jobs .card em { display: block; font-size: 14px; }
.cards.jobs .card span { display: block; }
.main .cards.places { grid-template-columns: repeat(3, 1fr); }
.cards.fleet { grid-template-columns: repeat(5, 1fr); }
.card.offer { cursor: default; }
.card.offer:hover { border-color: var(--line); }
.card.offer .button { padding: 1px 7px; font-size: 13px; white-space: nowrap; align-self: flex-start; margin-top: auto; }
.cards.places .offer em, .cards.places .offer .button { display: block; margin-top: 2px; }
.button:disabled { color: var(--dim); cursor: default; border-color: var(--line); }
.button.asking { border-color: var(--red); color: var(--red); }
.refused { color: var(--red); }
.progress { height: 6px; background: var(--line); margin: 14px 0 6px; }
.progress div { height: 100%; width: 0; background: var(--amber); }
.strip { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); display: flex;
    background: rgba(12, 14, 15, .82); border: 1px solid var(--line); border-radius: 4px; }
.gauge { padding: 3px 10px; min-width: 68px; text-align: center; border-left: 1px solid var(--line);
    white-space: nowrap; }
.gauge:first-child { border-left: 0; }
.gauge small { display: block; color: var(--dim); font-size: 10px; }
.gauge b { font-size: 17px; font-weight: 600; }
.coach { position: fixed; top: 64px; left: 50%; transform: translateX(-50%); max-width: min(720px, 92vw);
    width: max-content; text-align: center; }
.coach div { background: rgba(12, 14, 15, .82); border-radius: 4px; padding: 4px 14px; margin-bottom: 4px; }
.coach .warning { background: var(--red); color: #fff; font-weight: 700; }
.stick { position: fixed; right: 14px; bottom: 14px; width: 92px; height: 108px; }
.stick .box { position: relative; width: 92px; height: 92px; border: 1px solid var(--line);
    background: rgba(12, 14, 15, .7); }
.stick .box::before, .stick .box::after { content: ""; position: absolute; background: var(--line); }
.stick .box::before { left: 50%; top: 0; width: 1px; height: 100%; }
.stick .box::after { top: 50%; left: 0; height: 1px; width: 100%; }
.dot { position: absolute; width: 10px; height: 10px; margin: -5px; border-radius: 50%;
    background: var(--amber); z-index: 1; }
.pedal { position: relative; height: 8px; margin-top: 5px; background: rgba(12, 14, 15, .7);
    border: 1px solid var(--line); }
.pedal .dot { top: 3px; }
.button.hints { position: fixed; right: 14px; bottom: 134px; width: 92px; padding: 3px 0;
    pointer-events: auto; background: rgba(12, 14, 15, .7); color: var(--dim); font-size: 12px; }
.button.hints:hover { color: var(--text); }
.tooltip { position: fixed; background: var(--ink); border: 1px solid var(--amber); padding: 3px 9px;
    border-radius: 3px; white-space: nowrap; font-size: 13px; }
.subtitles { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%);
    max-width: min(760px, calc(100vw - 260px)); width: max-content; padding: 6px 16px;
    background: rgba(12, 14, 15, .82); border-radius: 4px; font-size: 15px; }
.subtitles b { margin-right: 10px; color: var(--amber); }
.subtitles[data-kind="crew"] b { color: var(--green); }
.subtitles[data-kind="cabin"] b { color: #8fc3e8; }
.hint { position: fixed; left: 14px; bottom: 14px; color: var(--text); background: rgba(12, 14, 15, .7);
    padding: 4px 10px; border-radius: 4px; font-size: 12px; }
.map { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center;
    gap: 14px; background: rgba(8, 9, 10, .6); pointer-events: auto; }
.map canvas { border: 1px solid var(--line); background: var(--panel); cursor: crosshair; }
.map .route { width: 280px; max-height: calc(100vh - 40px); overflow: auto; background: var(--panel);
    border: 1px solid var(--line); border-radius: 6px; padding: 14px 16px; }
.map .places { display: grid; gap: 6px; margin-bottom: 12px; }
.map .card { padding: 5px 10px; }
.map .card.refused strong { color: var(--dim); }
.map .summary { margin-bottom: 6px; }
.map .summary.refused { color: var(--red); }
.button:disabled { opacity: .45; cursor: default; border-color: var(--line); }
@media (max-width: 1100px) { .gauge { min-width: 58px; padding: 3px 7px; } .main .sheet { width: 600px; }
    .screen { padding: 12px; } }
@media (max-height: 860px) { .main .sheet { padding: 8px 16px; } .main h1 { font-size: 20px; }
    .main h3 { margin: 7px 0 4px; } .main .card { padding: 4px 8px; line-height: 1.35; }
    .main .card strong { font-size: 14px; } .main .card span { font-size: 11px; }
    .main .row { margin-top: 7px; } .main .button { padding: 4px 12px; } }
`;
