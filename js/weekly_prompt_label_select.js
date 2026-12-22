import { app } from "/scripts/app.js";
import { detectLocale, stringsFor } from "./weekly_prompt_i18n.js?v=20261212n";

/**
 * Shared label-selection view for WeeklyPromptList / WeeklyPromptBatch.
 *
 * Self-contained entry file (2026-12-12 real-screen finding): the
 * previous split (weekly_prompt_list.js importing
 * weekly_prompt_select.js) never took over the real screen -- the
 * old week-map view kept rendering after repeated hard reloads,
 * although the server served the new bytes. This file therefore
 * carries the whole view under a NEW url, registers itself at the
 * bottom like the old self-contained list file did, and actively
 * removes a legacy view widget if one attached first. The old
 * list/batch/select files are now no-op stubs.
 *
 * mode="all": whole week is the generation target, but the view is
 *             still ONE column: one summary row per weekday (filled /
 *             target / empty counts), never 7 columns of labels.
 * mode="day": only the selected weekday is loaded from the Calendar
 *             at render time and shown as one vertical column of its
 *             10 slots; clicking a row toggles whether that cell is
 *             generated. Other weekdays' labels are not put into the
 *             view at all (2026-12-12: weekday frames overflowed the
 *             node when everything was stuffed in).
 *             Empty cells cannot be selected. The selection is stored
 *             in the hidden `selected_cells` widget (JSON list of cell
 *             keys) so it is saved with the workflow. An unset value
 *             means "every cell selected" (initial state / legacy).
 *
 * The view never owns calendar data: it follows the calendar_data
 * input link back to the parent WeeklyPromptCalendar node and reads
 * that node's calendar_data_store widget, like the old week map did.
 */

export const LABEL_SELECT_VERSION = "20261212n";
/**
 * List sits beside the Calendar as a fixed 150px column
 * (2026-12-12: "こていだと150くらいかなぁ"). Fixed means fixed:
 * a saved workflow width (the ~300px seen on the real screen, old
 * 460/320/240 defaults, or a deliberate drag) is pulled back to
 * 150px on attach and on resize, so every workflow looks the same
 * beside the Calendar.
 * The on-screen version label was removed for the 1.0.0 release
 * (2026-12-12: "バージョン表記を外して"); LABEL_SELECT_VERSION
 * remains only as an internal attach/cache guard.
 */
export const LIST_NODE_WIDTH = 150;
/**
 * Shelf height matches the Calendar cell's label + prompt height
 * (label input 24px + margin 2px + prompt input 24px, plus the
 * shelf's own padding/gaps = 60px), instead of stretching to fill
 * a 1240px node (2026-12-12: "縦が長い" "セルをプロカレのラベルと
 * プロンプトの高さと同じ高さにして"). Node height follows from
 * header + 10 shelves, so the List ends up shorter than the
 * Calendar instead of as tall as it.
 */
export const LIST_CELL_HEIGHT = 60;
export const LIST_NODE_HEIGHT = 1080;
export const BATCH_NODE_WIDTH = 400;
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_HEADER_COLORS = { Sat: "#00d2ff", Sun: "#ff4da6" };
/**
 * Checkbox glyph colours, shared by the cells and the mode switches
 * so the two never drift apart (2026-12-12: "チェックの色も統一
 * したい"): selected/active is orange, unselected/inactive is gray.
 */
export const CHECK_SELECTED_COLOR = "#ff9a00";
export const CHECK_UNSELECTED_COLOR = "#777777";
const COLOR_HEX = {
    silver: "#c0c0c0", red: "#ff0000", aqua: "#00ffff", green: "#008000",
    gold: "#ffd700", pink: "#ff69b4", orange: "#ff8c00", purple: "#8a2be2",
    yellow: "#ffff00", blue: "#0000ff", brown: "#8b4513", gray: "#808080",
    black: "#000000", white: "#ffffff",
};

function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
}

function readSourceData(node) {
    const input = (node.inputs || []).find((i) => i.name === "calendar_data");
    if (!input || input.link == null || !app.graph) return null;
    const link = app.graph.links ? app.graph.links[input.link] : null;
    if (!link) return null;
    const origin = app.graph.getNodeById(link.origin_id);
    if (!origin) return null;
    const widget = (origin.widgets || []).find((w) => w.name === "calendar_data_store");
    if (!widget) return null;
    return typeof widget.value === "string" ? widget.value : null;
}

function getWidget(node, name) {
    return (node.widgets || []).find((x) => x.name === name);
}

function widgetValue(node, name) {
    const w = getWidget(node, name);
    return w ? w.value : undefined;
}

function parseData(raw) {
    if (!raw) return {};
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch (e) {
        return {};
    }
}

/** Effective mode, mirroring _resolve_mode in weekly_prompt_list.py. */
function effectiveMode(node) {
    const mode = widgetValue(node, "mode");
    if (mode === "all" || mode === "day") return mode;
    return DAYS.includes(widgetValue(node, "day")) ? "day" : "all";
}

/** Selected key set, or null when unset (= every cell selected). */
function selectedSet(node) {
    const raw = widgetValue(node, "selected_cells");
    if (raw == null || String(raw).trim() === "") return null;
    try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return new Set(parsed.map(String));
    } catch (e) { /* fall through to comma form */ }
    return new Set(String(raw).split(",").map((s) => s.trim()).filter(Boolean));
}

function parseSlots(raw) {
    const text = String(raw || "").trim();
    if (!text) return null;
    const picked = new Set();
    for (const token of text.split(",")) {
        const n = parseInt(token.trim(), 10);
        if (n >= 1 && n <= 10) picked.add(n);
    }
    return picked.size ? picked : null;
}

function cellText(data, key) {
    return (data[key] || "").trim();
}

/** Ordered keys that will be generated, mirroring _selected_keys. */
function targetKeys(node, data) {
    const mode = effectiveMode(node);
    const includeEmpty = !!widgetValue(node, "include_empty");
    const slotFilter = parseSlots(widgetValue(node, "slots"));
    const selected = selectedSet(node);
    const days = mode === "day"
        ? (DAYS.includes(widgetValue(node, "day")) ? [widgetValue(node, "day")] : [])
        : DAYS;
    const keys = [];
    for (const day of days) {
        for (let slot = 1; slot <= 10; slot++) {
            if (slotFilter && !slotFilter.has(slot)) continue;
            const key = `${day}_${slot}`;
            if (mode === "day" && selected && !selected.has(key)) continue;
            if (!cellText(data, key) && !includeEmpty) continue;
            keys.push(key);
        }
    }
    return keys;
}

function colorSummary(data, t) {
    const finalized = (data.final_color_prompt_string || "").trim();
    if (finalized) return finalized;
    const colors = (data.selected_colors || []).filter((c) => c && c !== "none");
    if (!colors.length) return t.colorNone;
    const prefix = (data.selected_prefix || "").trim();
    return (prefix ? prefix + " " : "") + colors.join(" and ");
}

function chipsHtml(data) {
    const colors = (data.selected_colors || []).filter((c) => c && c !== "none");
    if (!colors.length) return "";
    return colors.map((c) => {
        const hex = COLOR_HEX[c] || "#888888";
        return `<span title="${escapeHtml(c)}" style="display: inline-block; flex: 0 0 auto; width: 10px; height: 10px; border-radius: 50%; background: ${hex}; border: 1px solid #555555; vertical-align: middle;"></span>`;
    }).join("");
}

/**
 * Cut out only the selected weekday's shelves from the Calendar data.
 * The day view is built from this slice alone, so other weekdays'
 * labels never enter the List DOM (one column, no overflow).
 */
export function sliceDayData(data, day) {
    const slice = {};
    if (!DAYS.includes(day)) return slice;
    for (let slot = 1; slot <= 10; slot++) {
        const key = `${day}_${slot}`;
        if (key in data) slice[key] = data[key];
        if ((key + "_label") in data) slice[key + "_label"] = data[key + "_label"];
    }
    // Colour fields are shared by the whole calendar, not per-day.
    for (const key of ["selected_colors", "selected_prefix",
                       "final_color_prompt_string"]) {
        if (key in data) slice[key] = data[key];
    }
    return slice;
}

function headerHtml(node, data, kind, t) {
    const mode = effectiveMode(node);
    const cells = targetKeys(node, data).length;
    let total = cells;
    let totalLabel = t.totalToGenerate;
    if (kind === "batch") {
        const per = Math.max(1, parseInt(widgetValue(node, "images_per_slot"), 10) || 1);
        total = cells * per;
        totalLabel = t.totalBatch(cells, per);
    }
    const modeLabel = mode === "day"
        ? escapeHtml(t.modeDay(t.days[widgetValue(node, "day")] || widgetValue(node, "day") || ""))
        : t.modeAll;
    const switchBtn = (value, label) => {
        const active = mode === value;
        const style = active
            ? "background: rgba(255,154,0,0.28); border: 1px solid #ff9a00; color: #ffffff; font-weight: bold;"
            : "background: #333434; border: 1px solid #555555; color: #cccccc;";
        // The front checkbox glyph takes the cell colours (orange
        // when active, gray when inactive); only the glyph is
        // recoloured, the label text keeps the button colour.
        const glyph = label.slice(0, 1);
        const rest = label.slice(1);
        const checkColor = active ? CHECK_SELECTED_COLOR : CHECK_UNSELECTED_COLOR;
        const labelHtml = `<span data-mode-check="1" style="color: ${checkColor};">${glyph}</span>${escapeHtml(rest)}`;
        return `<button type="button" data-mode-switch="${value}" aria-pressed="${active}" style="display: block; width: 100%; max-width: 100%; box-sizing: border-box; min-width: 0; overflow-wrap: anywhere; white-space: normal; padding: 6px 4px; border-radius: 5px; font-size: 13px; text-align: center; cursor: pointer; ${style}">${labelHtml}</button>`;
    };
    // Colour and counts stack vertically (2026-12-12: "色とかの表示を
    // 縦並びにして、幅をちじめよう"), so the List can stay a narrow
    // column beside the Calendar. "全部一括" is a full-width switch
    // into whole-week generation, visible without hunting the mode
    // widget; the weekday switch sits under it.
    // The colour row itself is one compact 18px line (2026-12-12:
    // "色の行を圧迫しない形で縮めて"): it no longer wraps into a
    // second line that presses on the header, and the text is not
    // squeezed either -- a long colour string ellipsises with the
    // full text in the title, while the colour chips stay visible.
    return `<div data-header-stack="1" style="display: flex; flex-direction: column; gap: 4px; flex: 0 0 auto; width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; overflow: hidden; font-size: 12px; color: #dddddd; margin-bottom: 6px;">
        <div data-mode-stack="1" style="display: flex; flex-direction: column; align-items: center; gap: 2px; width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box;">
            <span style="font-weight: bold; font-size: 13px; max-width: 100%; min-width: 0; overflow-wrap: anywhere; text-align: center;">${modeLabel}</span>
        </div>
        ${switchBtn("all", mode === "all" ? t.bulkAllActive : t.bulkAll)}
        ${switchBtn("day", mode === "day" ? t.bulkDayActive : t.bulkDay)}
        <div data-color-row="1" title="${t.color}: ${escapeHtml(colorSummary(data, t))}" style="display: flex; align-items: center; justify-content: center; gap: 3px; width: 100%; max-width: 100%; min-width: 0; height: 18px; min-height: 18px; max-height: 18px; box-sizing: border-box; overflow: hidden; font-size: 11px; line-height: 1.3; white-space: nowrap; text-align: center;"><span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${t.color}: ${escapeHtml(colorSummary(data, t))}</span>${chipsHtml(data)}</div>
        <div style="text-align: center; overflow-wrap: anywhere;">${t.selectedCells}: <b>${cells}</b></div>
        <div style="text-align: center; overflow-wrap: anywhere;">${totalLabel}: <b>${total}</b></div>
    </div>`;
}

/**
 * All-mode view: ONE column, one summary row per weekday.
 * The generation target is still the whole week, but stuffing all
 * 7 weekdays' labels into the node overflowed it, and the Calendar
 * sitting next to the List already shows every label. What the
 * person needs here is how much will be generated per weekday, so
 * each row shows filled shelves, this run's target count (slots
 * filter and include_empty applied, mirroring targetKeys), and the
 * empty count. No labels are rendered in this mode.
 */
export function weekSummaryHtml(node, data, t = stringsFor(detectLocale(app))) {
    const includeEmpty = !!widgetValue(node, "include_empty");
    const slotFilter = parseSlots(widgetValue(node, "slots"));
    let html = `<div style="display: flex; flex-direction: column; gap: 5px; width: 100%; max-width: 100%; min-width: 0; flex: 1 1 auto; min-height: 0; box-sizing: border-box; overflow: hidden;">`;
    for (const day of DAYS) {
        let filled = 0;
        let target = 0;
        for (let slot = 1; slot <= 10; slot++) {
            const key = `${day}_${slot}`;
            const has = !!cellText(data, key);
            if (has) filled++;
            if (slotFilter && !slotFilter.has(slot)) continue;
            if (!has && !includeEmpty) continue;
            target++;
        }
        const headerColor = DAY_HEADER_COLORS[day] || "#ffffff";
        const rowStyle = target > 0
            ? "background: rgba(255,154,0,0.18); border: 1px solid #ff9a00;"
            : "background: #2c2d2d; border: 1px solid #3a3a3a; opacity: 0.55;";
        // Selection status stacks vertically (2026-12-12: "選択ステータス
        // 表示" "縦並びになってなくね？" "これで幅縮めて"): weekday on
        // top, counts under it -- nothing sits side by side, so the
        // List stays a fixed 150px beside the Calendar.
        html += `<div data-day-summary="${day}" data-status-stack="1" style="display: flex; flex-direction: column; align-items: center; justify-content: center; flex: 1 1 0; min-height: 0; width: 100%; max-width: 100%; min-width: 0; gap: 1px; padding: 3px 4px; border-radius: 5px; box-sizing: border-box; overflow: hidden; ${rowStyle}">`
            + `<span style="font-size: 15px; font-weight: bold; text-align: center; color: ${headerColor};">${t.days[day] || day}</span>`
            + `<span style="min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 1px;">`
            + `<span style="font-size: 12px; color: #dddddd; text-align: center; white-space: nowrap;">${t.filled(filled)}</span>`
            + `<span style="font-size: 12px; font-weight: bold; color: #ffffff; text-align: center; white-space: nowrap;">${t.toGenerate(target)}</span>`
            + `<span style="font-size: 12px; color: #999999; text-align: center; white-space: nowrap;">${t.empty(10 - filled)}</span></span>`
            + `</div>`;
    }
    html += `</div>`;
    // No explanatory sentence under the view (2026-12-12:
    // "ラベルをクリックすると文章いらない" "これで幅広くなってる"):
    // the footer text only made the narrow List wider/taller.
    return html;
}

export function dayListHtml(node, data, t = stringsFor(detectLocale(app))) {
    const day = widgetValue(node, "day");
    if (!DAYS.includes(day)) {
        return `<div style="font-size: 14px; color: #ffcc88; padding: 8px 0;">${t.selectWeekday}</div>`;
    }
    const selected = selectedSet(node);
    let html = `<div style="display: flex; flex-direction: column; gap: 5px; width: 100%; max-width: 100%; min-width: 0; flex: 0 0 auto; min-height: 0; box-sizing: border-box; overflow: hidden;">`;
    for (let slot = 1; slot <= 10; slot++) {
        const key = `${day}_${slot}`;
        const hasPrompt = !!cellText(data, key);
        const label = (data[key + "_label"] || "").trim() || key;
        const isSelected = hasPrompt && (selected === null || selected.has(key));
        // Selection status stacks vertically: check mark, Slot number
        // and label each get their own centred line (never side by
        // side), which is what lets the node stay 150px wide.
        const base = `display: flex; flex-direction: column; align-items: center; justify-content: center; flex: 0 0 ${LIST_CELL_HEIGHT}px; height: ${LIST_CELL_HEIGHT}px; min-height: ${LIST_CELL_HEIGHT}px; max-height: ${LIST_CELL_HEIGHT}px; width: 100%; max-width: 100%; min-width: 0; gap: 1px; padding: 3px 4px; border-radius: 5px; box-sizing: border-box; overflow: hidden;`;
        if (!hasPrompt) {
            // Empty shelf is THREE lines, not four (2026-12-12 English
            // screenshot: dash + Slot + label + note overflowed the
            // 60px shelf and the label overlapped the note). The dash
            // shares the Slot line, every line is flex: 0 0 auto with
            // an explicit line-height so nothing shrinks into its
            // neighbour, and the note may wrap to a second line --
            // 11px slot + 12px label + 2x10px note at 1.15 line-height
            // plus gaps/padding still fits inside 60px.
            html += `<div data-cell-key="${key}" data-empty="1" data-status-stack="1" style="${base} background: #2c2d2d; border: 1px solid #3a3a3a; opacity: 0.45; cursor: not-allowed;">
                <span style="flex: 0 0 auto; max-width: 100%; font-size: 11px; line-height: 1.15; color: #999999; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: center;">– ${t.slot(slot)}</span>
                <span style="flex: 0 0 auto; max-width: 100%; font-size: 12px; line-height: 1.15; color: #bbbbbb; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(label)}</span>
                <span style="flex: 0 0 auto; max-width: 100%; font-size: 10px; line-height: 1.15; color: #888888; font-style: italic; text-align: center; overflow-wrap: anywhere;">${t.noPromptNotSelectable}</span>
            </div>`;
        } else {
            const style = isSelected
                ? "background: rgba(255,154,0,0.18); border: 1px solid #ff9a00;"
                : "background: #333434; border: 1px solid #444444;";
            html += `<div data-cell-key="${key}" data-status-stack="1" role="checkbox" aria-checked="${isSelected}" style="${base} ${style} cursor: pointer;">
                <span style="flex: 0 0 auto; font-size: 13px; line-height: 1.15; text-align: center; color: ${isSelected ? CHECK_SELECTED_COLOR : CHECK_UNSELECTED_COLOR};">${isSelected ? "☑" : "☐"}</span>
                <span style="flex: 0 0 auto; font-size: 11px; line-height: 1.15; color: #999999; white-space: nowrap; text-align: center;">${t.slot(slot)}</span>
                <span style="flex: 0 0 auto; width: 100%; max-width: 100%; min-width: 0; font-size: 12px; font-weight: bold; line-height: 1.15; color: #ffffff; text-align: center; padding: 2px 3px; box-sizing: border-box; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(label)}</span>
</div>`;
        }
    }
    html += `</div>`;
    // No explanatory sentence under the shelves (see weekSummaryHtml):
    // clicking a label just toggles its selection, with no text
    // appearing and nothing pushing the node wider.
    return html;
}

/**
 * Whole view HTML for the current mode. Day mode reads only the
 * selected weekday's slice out of the Calendar data; all mode shows
 * the one-column weekday summary. Either way the body is a single
 * column that stays inside the node width.
 */
export function buildViewHtml(node, data, kind, locale) {
    const t = stringsFor(locale || detectLocale(app));
    const mode = effectiveMode(node);
    const body = mode === "day"
        ? dayListHtml(node, sliceDayData(data, widgetValue(node, "day")), t)
        : weekSummaryHtml(node, data, t);
    return headerHtml(node, data, kind, t) + body;
}

/**
 * The frontend does not materialize the optional `mode` /
 * `selected_cells` inputs as widgets (verified on the real screen
 * 2026-12-12: neither the node nor the search preview showed them,
 * although object_info carries them). Add them from JS when missing,
 * with the legacy-inferred initial value (a specific day meant
 * day-mode, All meant whole-week), so existing workflows keep their
 * behaviour. They are appended after the legacy widgets, in the same
 * order as the Python optional inputs, so saved widget values keep
 * their positions. If a future frontend does create them from the
 * definition, getWidget finds them and nothing is added.
 */
function ensureStateWidgets(node) {
    if (!getWidget(node, "mode") && typeof node.addWidget === "function") {
        const inferred = DAYS.includes(widgetValue(node, "day")) ? "day" : "all";
        node.addWidget("combo", "mode", inferred, null, { values: ["all", "day"] });
    }
    if (!getWidget(node, "selected_cells") && typeof node.addWidget === "function") {
        node.addWidget("text", "selected_cells", "", null, {});
    }
}

/**
 * Keep the DOM view inside the node width (2026-12-12 real screen:
 * the dark view area spilled far right of a narrow List node). The
 * old computeSize reported at least 420px, and the attach-time
 * setSize forced List to 1040px wide, which the frontend then
 * shrank back -- leaving the DOM element at the wide size while the
 * node outline stayed narrow. Now the reported width always follows
 * the current node width, and the element itself is clamped to
 * 100% of its slot, so widening/narrowing the node carries the view
 * with it instead of overflowing.
 */
function viewWidth(node) {
    const w = (node.size && node.size[0]) || LIST_NODE_WIDTH;
    return Math.max(0, w - 20);
}

function fitViewElement(widget) {
    const el = widget && widget.element;
    if (!el || !el.style) return;
    el.style.setProperty("width", "100%", "important");
    el.style.setProperty("max-width", "100%", "important");
    el.style.setProperty("box-sizing", "border-box", "important");
    el.style.setProperty("overflow-x", "hidden", "important");
    // No scrollbar on the List (2026-12-12: "スクロールバーが出るのは
    // なに？" "これいらんやろ"): the shelves flex to the node
    // height, so there is never anything to scroll to.
    el.style.setProperty("overflow-y", "hidden", "important");
    el.style.setProperty("overflow", "hidden", "important");
    el.style.setProperty("min-width", "0", "important");
}

function fitViewWidget(node, widget) {
    if (!widget) return;
    widget.computeSize = () => [
        viewWidth(node),
        Math.max(470, ((node.size && node.size[1]) || LIST_NODE_HEIGHT) - 220),
    ];
    fitViewElement(widget);
}

/** Remove a view widget and its DOM element from the node. */
function removeViewWidget(node, widget) {
    if (!widget) return;
    if (Array.isArray(node.widgets)) {
        const i = node.widgets.indexOf(widget);
        if (i >= 0) node.widgets.splice(i, 1);
    }
    try { if (typeof widget.onRemove === "function") widget.onRemove(); } catch (e) { /* keep removing */ }
    const el = widget.element;
    if (el && typeof el.remove === "function") el.remove();
    else if (el && el.parentNode) el.parentNode.removeChild(el);
}

/**
 * Pin the node size. List width is FIXED at 150px: whatever width a
 * saved workflow carries (~300px on the real screen, old defaults,
 * or a user drag) is reset to 150px here, on attach and on resize.
 * Height is pinned to LIST_NODE_HEIGHT (header + 10 shelves at
 * Calendar label+prompt height), so a saved 1240px List shrinks
 * instead of staying long. Batch keeps its wider, resizable
 * behaviour above the same height floor.
 */
export function enforceNodeSize(node, kind) {
    const minHeight = LIST_NODE_HEIGHT;
    if (kind === "list") {
        node.min_size = [LIST_NODE_WIDTH, minHeight];
        node.max_size = [LIST_NODE_WIDTH, minHeight];
    } else {
        node.min_size = [360, minHeight];
    }
    if (!node.size || typeof node.setSize !== "function") return;
    let width = node.size[0];
    if (kind === "list") width = LIST_NODE_WIDTH;
    else if (width < 360) width = BATCH_NODE_WIDTH;
    const height = kind === "list"
        ? LIST_NODE_HEIGHT
        : Math.max(node.size[1] || 0, minHeight);
    if (width !== node.size[0] || height !== node.size[1]) {
        node.setSize([width, height]);
    }
}

export function attachLabelSelectView(node, kind) {
    const viewName = kind === "batch" ? "weekly_batch_view_v2" : "weekly_list_view_v2";
    const legacyName = kind === "batch" ? "weekly_batch_view" : "weekly_list_view";
    // Ensure mode/selected_cells even if an older cached copy of this
    // module attached the view first (that copy had no mode widget);
    // ensureStateWidgets is a no-op when the widgets already exist.
    ensureStateWidgets(node);
    // Fixed 150px List width applies even when the view is already
    // attached (existing workflow restored in the same session).
    enforceNodeSize(node, kind);
    // Take over from a legacy view: if the old week-map code (or an
    // older cached copy) attached first, its widget must not block
    // this view -- remove it and its element, then attach fresh.
    // The old code only ever created the legacy-named widget, so a
    // v2 widget carrying our marker is the only "already attached"
    // state; anything else is replaced.
    removeViewWidget(node, getWidget(node, legacyName));
    const existingView = getWidget(node, viewName);
    if (existingView && node.__weeklyLabelSelectAttached === LABEL_SELECT_VERSION) {
        fitViewWidget(node, existingView);
        return null;
    }
    if (existingView) removeViewWidget(node, existingView);
    node.__weeklyLabelSelectAttached = LABEL_SELECT_VERSION;

    // Size already pinned by enforceNodeSize above: List is a fixed
    // 150px column, LIST_NODE_HEIGHT tall; Batch keeps a little
    // more room for its seed controls.

    const container = document.createElement("div");
    container.style.cssText =
        "display: flex; flex-direction: column; width: 100%; max-width: 100%; min-width: 0; height: 100%; background: #292a2a; border-radius: 6px; " +
        "padding: 6px; box-sizing: border-box; overflow: hidden; " +
        "font-family: sans-serif; user-select: none;";
    container.addEventListener("mousedown", (e) => e.stopPropagation());
    container.addEventListener("pointerdown", (e) => e.stopPropagation());

    // Hide the selection-state widget; the view above is its editor.
    const selWidget = getWidget(node, "selected_cells");
    if (selWidget) {
        selWidget.hidden = true;
        selWidget.serialize = true;
        selWidget.draw = function () {};
        selWidget.computeSize = () => [0, -4];
        if (selWidget.inputEl) selWidget.inputEl.style.display = "none";
    }

    let lastSignature = null;
    const render = () => {
        // Load from the Calendar at render time; in day mode only
        // the selected weekday's slice enters the view.
        const data = parseData(readSourceData(node));
        const mode = effectiveMode(node);
        container.innerHTML = buildViewHtml(node, data, kind);
        container.querySelectorAll("[data-mode-switch]").forEach((btn) => {
            btn.addEventListener("click", () => setMode(btn.dataset.modeSwitch));
        });
        if (mode === "day") {
            const dayData = sliceDayData(data, widgetValue(node, "day"));
            container.querySelectorAll("[data-cell-key]").forEach((row) => {
                if (row.dataset.empty) return;
                row.addEventListener("click", () => toggleCell(row.dataset.cellKey, dayData));
            });
        }
    };
    const refresh = (force) => {
        const signature = JSON.stringify([
            detectLocale(app),
            readSourceData(node),
            widgetValue(node, "mode"),
            widgetValue(node, "day"),
            widgetValue(node, "slots"),
            widgetValue(node, "images_per_slot"),
            widgetValue(node, "include_empty"),
            widgetValue(node, "selected_cells"),
        ]);
        if (!force && signature === lastSignature) return;
        lastSignature = signature;
        render();
    };

    const markDirty = () => {
        const graph = node.graph || app.graph;
        if (graph?.setDirtyCanvas) graph.setDirtyCanvas(true, true);
        if (app.canvas?.setDirty) app.canvas.setDirty(true, true);
    };

    const setSelected = (keysOrNull) => {
        if (!selWidget) return;
        selWidget.value = keysOrNull === null ? "" : JSON.stringify(keysOrNull);
        if (typeof selWidget.callback === "function") {
            try { selWidget.callback(selWidget.value); } catch (e) { /* view refresh below */ }
        }
        markDirty();
        refresh(true);
    };

    const setMode = (value) => {
        if (value !== "all" && value !== "day") return;
        const modeWidget = getWidget(node, "mode");
        if (!modeWidget || modeWidget.value === value) { refresh(true); return; }
        modeWidget.value = value;
        // The wrapped mode callback handles the day-mode reset and
        // refresh; fall back to a plain refresh if it is absent.
        if (typeof modeWidget.callback === "function") {
            try { modeWidget.callback(value); return; } catch (e) { /* refresh below */ }
        }
        markDirty();
        refresh(true);
    };

    const toggleCell = (key, data) => {
        const day = widgetValue(node, "day");
        let selected = selectedSet(node);
        if (selected === null) {
            // Materialize the initial all-selected state, then toggle.
            selected = new Set();
            for (let slot = 1; slot <= 10; slot++) {
                const k = `${day}_${slot}`;
                if (cellText(data, k)) selected.add(k);
            }
        }
        if (selected.has(key)) selected.delete(key);
        else selected.add(key);
        const ordered = [...selected].sort(
            (a, b) => parseInt(a.split("_")[1], 10) - parseInt(b.split("_")[1], 10));
        setSelected(ordered);
    };

    const widget = node.addDOMWidget(
        viewName,
        "custom", container, {
            serialize: false,
            hideOnZoom: false,
            getValue() { return ""; },
            setValue() {},
        });
    fitViewWidget(node, widget);

    // Follow user resizing: re-clamp the element and redraw so the
    // view tracks the node width in both directions.
    const origOnResize = node.onResize;
    node.onResize = function (...args) {
        const result = origOnResize ? origOnResize.apply(this, args) : undefined;
        // Fixed width: a drag on the List edge snaps back to 150px
        // (height may still change). Guarded, since setSize can
        // re-enter onResize.
        if (kind === "list" && !node.__weeklyFixingWidth
                && node.size && node.size[0] !== LIST_NODE_WIDTH) {
            node.__weeklyFixingWidth = true;
            try { enforceNodeSize(node, kind); }
            finally { node.__weeklyFixingWidth = false; }
        }
        fitViewWidget(node, widget);
        markDirty();
        return result;
    };

    const origConnectionsChange = node.onConnectionsChange;
    node.onConnectionsChange = function (...args) {
        const result = origConnectionsChange ? origConnectionsChange.apply(this, args) : undefined;
        refresh(true);
        return result;
    };
    const origConfigure = node.onConfigure;
    node.onConfigure = function (...args) {
        const result = origConfigure ? origConfigure.apply(this, args) : undefined;
        refresh(true);
        return result;
    };
    const origDrawForeground = node.onDrawForeground;
    node.onDrawForeground = function (...args) {
        if (origDrawForeground) origDrawForeground.apply(this, args);
        refresh(false);
    };

    for (const name of ["mode", "day", "slots", "images_per_slot", "include_empty"]) {
        const w = getWidget(node, name);
        if (!w) continue;
        const origCallback = w.callback;
        w.callback = function (value, ...rest) {
            const result = origCallback ? origCallback.call(this, value, ...rest) : undefined;
            if (name === "mode" && value === "day"
                    && !DAYS.includes(widgetValue(node, "day"))) {
                const dayWidget = getWidget(node, "day");
                if (dayWidget) dayWidget.value = "Mon";
                setSelected(null);
            } else if (name === "day") {
                // Switching weekday starts from all-selected again.
                setSelected(null);
            }
            refresh(true);
            return result;
        };
    }

    refresh(true);
    return widget;
}

/**
 * Attach the view to a List/Batch node, whichever lifecycle hook
 * delivered it. The class check accepts comfyClass or type: the old
 * week-map code proved comfyClass works on this frontend, but if a
 * frontend build ever stops setting it, type still identifies the
 * node instead of silently skipping the view.
 */
export function nodeKind(node) {
    const cls = node && (node.comfyClass || node.type);
    if (cls === "WeeklyPromptList") return "list";
    if (cls === "WeeklyPromptBatch") return "batch";
    return null;
}

export function attachForNode(node) {
    const kind = nodeKind(node);
    if (kind) attachLabelSelectView(node, kind);
}

export function registerLabelSelectExtension(name) {
    // A duplicate extension name must not cancel the rest of the
    // setup: if registerExtension throws (name already taken by an
    // earlier copy of this code), log it and still sweep the graph.
    const registry = (typeof window !== "undefined" && window.__weeklyLabelSelectRegistered)
        || (typeof window !== "undefined" ? (window.__weeklyLabelSelectRegistered = {}) : {});
    if (!registry[name]) {
        registry[name] = true;
        try {
            app.registerExtension({
                name,
                // Same proven pattern as the Calendar node: wrap the
                // node prototype so creation AND restore (onConfigure)
                // both attach, independent of nodeCreated timing.
                async beforeRegisterNodeDef(nodeType, nodeData) {
                    const kind = nodeData && nodeData.name === "WeeklyPromptList" ? "list"
                        : nodeData && nodeData.name === "WeeklyPromptBatch" ? "batch" : null;
                    if (!kind || nodeType.prototype.__weeklyLabelSelectWrapped) return;
                    nodeType.prototype.__weeklyLabelSelectWrapped = LABEL_SELECT_VERSION;
                    const origOnNodeCreated = nodeType.prototype.onNodeCreated;
                    nodeType.prototype.onNodeCreated = function (...args) {
                        const result = origOnNodeCreated
                            ? origOnNodeCreated.apply(this, args) : undefined;
                        attachLabelSelectView(this, kind);
                        return result;
                    };
                    const origOnConfigure = nodeType.prototype.onConfigure;
                    nodeType.prototype.onConfigure = function (...args) {
                        const result = origOnConfigure
                            ? origOnConfigure.apply(this, args) : undefined;
                        attachLabelSelectView(this, kind);
                        return result;
                    };
                },
                async nodeCreated(node) {
                    attachForNode(node);
                },
                // Existing workflows: nodeCreated alone does not cover
                // nodes restored from a saved graph.
                loadedGraphNode(node) {
                    attachForNode(node);
                },
            });
        } catch (e) {
            console.warn("[WeeklyPromptCalender] label-select registration skipped:", e);
        }
    }
    // Registration can happen after the graph was already restored
    // (e.g. weekly_prompt_calendar.js loads this module dynamically),
    // in which case loadedGraphNode has already fired for the nodes
    // on screen. Sweep the current graph so those nodes still get
    // mode + view. attachForNode is idempotent.
    try {
        const nodes = (app.graph && (app.graph._nodes || app.graph.nodes)) || [];
        for (const node of nodes) attachForNode(node);
    } catch (e) { /* graph not ready yet; hooks above will cover it */ }
}

// Self-register like the old self-contained list file did. The
// calendar file also imports this module (versioned url) as a
// second path; the registry guard above keeps that from
// double-registering or throwing on a duplicate name.
registerLabelSelectExtension("ComfyUI.weekly_prompt_label_select_v2");
