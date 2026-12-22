import { app } from "/scripts/app.js";
import { currentStrings } from "./weekly_prompt_i18n.js?v=20261212n";

const STYLES = {
    selectedBorder: "#ff9a00",
    selectedBg: "rgba(255, 154, 0, 0.2)",
    unselectedLabelColor: "#ffffff",
    unselectedLabelFontSize: "14px",
    unselectedLabelFontWeight: "bold",
    labelInputBg: "#111212",
    labelInputColor: "#ff9a00",
    labelInputBorder: "#555555",
    promptTextColor: "#ffffff",
    promptFontSize: "13px",
};

const SLOT_RENAME = {
    morning: "1",
    noon: "2",
    evening: "3",
    night: "4",
    sleep: "5",
    extra1: "6",
    extra2: "7",
    extra3: "8",
    extra4: "9",
    extra5: "10",
};

app.registerExtension({
    name: "ComfyUI.weekly_prompt_calendar",
    async beforeRegisterNodeDef(nodeType, nodeData, app) {
        if (nodeData.name !== "WeeklyPromptCalendar") return;

        const origOnNodeCreated = nodeType.prototype.onNodeCreated;

        nodeType.prototype.onNodeCreated = function () {
            if (origOnNodeCreated) origOnNodeCreated.apply(this, arguments);

            const node = this;
            // Display follows the ComfyUI system language
            // (weekly_prompt_i18n.js): ja UI -> Japanese, else English.
            const t = currentStrings(app);
            const nodeW = 1040;
            const nodeH = 1240;
            const widgetH = 1185;

            if (!node.size || node.size[0] < 720) node.size = [nodeW, nodeH];
            node.min_size = [720, nodeH];
            node.onResize = function (size) {
                size[0] = Math.max(720, size[0]);
                size[1] = Math.max(nodeH, size[1]);
            };

            const store = node.widgets ? node.widgets.find(w => w.name === "calendar_data_store") : null;
            if (store) {
                store.hidden = true;
                store.draw = function () {};
                store.computeSize = () => [0, -4];
                if (store.inputEl) store.inputEl.style.display = "none";
                store.serialize = true;
            }

            const readStoreObject = () => {
                if (!store || store.value == null || store.value === "") return {};
                try {
                    if (typeof store.value === "object") return store.value || {};
                    return JSON.parse(store.value || "{}");
                } catch (e) {
                    return {};
                }
            };

            let data = readStoreObject();

            const ensureDataDefaults = () => {
                if (!data || typeof data !== "object") data = {};
                if (!data.selected_key) data.selected_key = "Mon_1";
                if (!data.selected_colors || !Array.isArray(data.selected_colors) || data.selected_colors.length === 0) {
                    data.selected_colors = ["none"];
                }
                if (!data.selected_prefix) data.selected_prefix = "";
                if (data.selected_colors.length === 1 && data.selected_colors[0] === "none") {
                    data.selected_prefix = "";
                }
            };

            const isNoneColor = () =>
                data.selected_colors.length === 1 && data.selected_colors[0] === "none";

            const colorPalette = [
                { name: "none", hex: "#333333", label: t.colors.none },
                { name: "silver", hex: "#c0c0c0", label: t.colors.silver },
                { name: "red", hex: "#ff0000", label: t.colors.red },
                { name: "aqua", hex: "#00ffff", label: t.colors.aqua },
                { name: "green", hex: "#008000", label: t.colors.green },
                { name: "gold", hex: "#ffd700", label: t.colors.gold },
                { name: "pink", hex: "#ff69b4", label: t.colors.pink },
                { name: "orange", hex: "#ff8c00", label: t.colors.orange },
                { name: "purple", hex: "#8a2be2", label: t.colors.purple },
                { name: "yellow", hex: "#ffff00", label: t.colors.yellow },
                { name: "blue", hex: "#0000ff", label: t.colors.blue },
                { name: "brown", hex: "#8b4513", label: t.colors.brown },
                { name: "gray", hex: "#808080", label: t.colors.gray },
                { name: "black", hex: "#000000", label: t.colors.black },
                { name: "white", hex: "#ffffff", label: t.colors.white }
            ];

            const makeBtnHtml = (c) => `
                <button type="button" class="color-select-btn" data-color="${c.name}" style="flex: 1 1 0%; min-width: 0; text-align: center; padding: 5px 0; font-size: 12px; font-weight: bold; color: #ffffff; background: ${c.hex}; border: 1px solid #444; border-radius: 4px; cursor: pointer; user-select: none; text-shadow: 1px 1px 2px #000; box-sizing: border-box; outline: none !important; transition: all 0.1s ease;">
                    ${c.label}
                </button>
            `;
            const row1Html = colorPalette.slice(0, 7).map(makeBtnHtml).join("");
            const row2Html = colorPalette.slice(7, 15).map(makeBtnHtml).join("");

            const containerEl = document.createElement("div");
            containerEl.style.cssText = `display: flex; flex-direction: column; gap: 8px; width: 100% !important; box-sizing: border-box; padding: 0 10px; margin: 0 auto; position: relative; pointer-events: auto; overflow: visible;`;
            containerEl.addEventListener("mousedown", (e) => e.stopPropagation());
            containerEl.addEventListener("pointerdown", (e) => e.stopPropagation());

            const topEl = document.createElement("div");
            topEl.style.cssText = "display: flex; flex-direction: column; gap: 8px; padding: 10px; background: #292a2a; border-radius: 6px; box-sizing: border-box; width: 100%; margin: 0; overflow: visible;";
            topEl.innerHTML = `
                <div class="prompt-pop-host" style="display: flex; flex-direction: column; gap: 2px; width: 100%; box-sizing: border-box; position: relative; overflow: visible;">
                    <h3 style="margin: 0; font-size: 13px; color: #ffffff; font-weight: bold; user-select: none;">${t.basePrompt} <span style="font-size: 11px; font-weight: normal; color: #aaa;">${t.basePromptNote}</span></h3>
                    <textarea id="wl-base" placeholder="${t.basePromptPlaceholder}" style="width: 100%; height: 40px; background: #181919; color: #fff; border: 1px solid #444; border-radius: 4px; resize: none; font-size: 13px; padding: 4px; box-sizing: border-box; outline: none !important;"></textarea>
                </div>
                <fieldset style="display: flex; flex-direction: column; gap: 6px; width: 100%; box-sizing: border-box; border: none; margin: 0; padding: 0;">
                    <legend style="font-size: 13px; color: #ffffff; font-weight: bold; user-select: none; padding: 0; margin-bottom: 2px;">${t.colorSelect} <span style="font-size: 11px; font-weight: normal; color: #aaa;">${t.colorSelectNote}</span></legend>
                    <div style="display: flex; flex-direction: row; gap: 4px; width: 100%; box-sizing: border-box;">${row1Html}</div>
                    <div style="display: flex; flex-direction: row; gap: 4px; width: 100%; box-sizing: border-box;">${row2Html}</div>
                    <div style="display: flex; flex-direction: row; align-items: center; gap: 10px; width: 100%; box-sizing: border-box; padding: 4px 0 0 0; border-top: 1px solid #3d3f3f;">
                        <span style="font-size: 13px; font-weight: bold; color: #ffffff; user-select: none; white-space: nowrap; flex: 0 0 auto;">${t.colorIntensity} <span style="font-size: 11px; font-weight: normal; color: #aaa;">${t.colorIntensityNote}</span></span>
                        <div style="display: flex; flex-direction: row; gap: 6px; flex: 0 0 auto; justify-content: flex-start;">
                            <button type="button" id="btn-prefix-light" style="width: 85px; height: 28px; font-size: 12px; font-weight: bold; color: #ccc; background: #232424; border: 1px solid #444; border-radius: 4px; cursor: pointer; user-select: none; outline: none !important;">${t.prefixLight}</button>
                            <button type="button" id="btn-prefix-deep" style="width: 85px; height: 28px; font-size: 12px; font-weight: bold; color: #ccc; background: #232424; border: 1px solid #444; border-radius: 4px; cursor: pointer; user-select: none; outline: none !important;">${t.prefixDeep}</button>
                        </div>
                    </div>
                </fieldset>
                <div class="prompt-pop-host" style="display: flex; flex-direction: column; gap: 2px; width: 100%; box-sizing: border-box; position: relative; overflow: visible;">
                    <h3 style="margin: 0; font-size: 13px; color: #ffffff; font-weight: bold; user-select: none;">${t.endPrompt} <span style="font-size: 11px; font-weight: normal; color: #aaa;">${t.endPromptNote}</span></h3>
                    <textarea id="wl-end" placeholder="${t.endPromptPlaceholder}" style="width: 100%; height: 40px; background: #181919; color: #fff; border: 1px solid #444; border-radius: 4px; resize: none; font-size: 13px; padding: 4px; box-sizing: border-box; outline: none !important;"></textarea>
                </div>
            `;

            const gridEl = document.createElement("div");
            gridEl.style.cssText = "display: flex; flex-direction: column; gap: 6px; padding: 10px; background: #292a2a; border-radius: 6px; box-sizing: border-box; width: 100%; margin: 0; position: relative;";

            const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
            const slots = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];

            let gridHtml = `<h3 style="margin: 0 0 2px 0; font-size: 13px; color: #ffffff; font-weight: bold; user-select: none;">${t.calendar} <span style="font-size: 11px; font-weight: normal; color: #aaa;">${t.calendarNote}</span></h3>`;
            gridHtml += `<div style="display: flex; flex-direction: row; gap: 4px; width: 100%; box-sizing: border-box;">`;

            days.forEach(d => {
                const color = d === "Sat" ? "#00d2ff" : (d === "Sun" ? "#ff4da6" : "#ffffff");
                const slotsHtml = slots.map(s => `
                    <article class="calendar-cell" data-day="${d}" data-slot="${s}" style="position: relative; display: flex; flex-direction: column; width: 100%; height: 84px; min-height: 84px; max-height: 84px; padding: 4px; background: #232424; border: 1px solid #444; border-radius: 4px; cursor: pointer; box-sizing: border-box; flex: 0 0 auto; overflow: visible;">
                        <div class="slot-label" style="font-size: 11px; font-weight: bold; color: #888; text-align: center; user-select: none; border-bottom: 1px solid #383a3a; padding-bottom: 2px; margin-bottom: 3px;">${s}</div>
                        <div class="cell-content-area" style="display: flex; flex-direction: column; justify-content: center; flex: 1 1 auto; position: relative; width: 100%; overflow: visible;">
                            <input type="text" class="cell-label-input" placeholder="${t.labelPlaceholder}" style="display: none; width: 100%; height: 24px; background: ${STYLES.labelInputBg}; color: ${STYLES.labelInputColor}; border: 1px solid ${STYLES.labelInputBorder}; border-radius: 3px; font-size: 13px; font-weight: bold; padding: 0 3px; box-sizing: border-box; outline: none !important; margin-bottom: 2px;" />
                            <div class="custom-bg-label" style="display: block; width: 100%; font-size: ${STYLES.unselectedLabelFontSize}; font-weight: ${STYLES.unselectedLabelFontWeight}; color: ${STYLES.unselectedLabelColor}; user-select: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; padding: 2px 3px; box-sizing: border-box;"></div>
                            <div class="custom-no-prompt-status" style="display: none; width: 100%; font-size: 11px; font-style: italic; color: #888888; user-select: none; text-align: center; padding: 2px 3px; box-sizing: border-box; pointer-events: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${t.noPrompt}</div>
                            <textarea class="cell-prompt-input" placeholder="${t.promptPlaceholder}" style="display: none; width: 100%; height: 24px; background: rgba(0, 0, 0, 0.4); color: ${STYLES.promptTextColor}; border: 1px solid #555; border-radius: 3px; resize: none; font-size: 12px; padding: 2px 3px; box-sizing: border-box; outline: none !important;"></textarea>
                        </div>
                    </article>
                `).join("");

                gridHtml += `
                    <section style="flex: 1 1 0%; min-width: 0; display: flex; flex-direction: column; gap: 3px; box-sizing: border-box;">
                        <header style="text-align: center; font-weight: bold; font-size: 14px; border-bottom: 2px solid #444; padding-bottom: 2px; margin-bottom: 1px; width: 100%; color: ${color}; user-select: none;">${t.days[d] || d}</header>
                        ${slotsHtml}
                    </section>
                `;
            });
            gridHtml += `</div>`;
            gridEl.innerHTML = gridHtml;

            containerEl.appendChild(topEl);
            containerEl.appendChild(gridEl);

            let suppressNotify = true;
            let notifyRaf = null;

            const notifyWorkflowChanged = () => {
                if (suppressNotify || notifyRaf != null) return;
                notifyRaf = requestAnimationFrame(() => {
                    notifyRaf = null;
                    const graph = node.graph || app.graph || app.rootGraph;
                    if (graph?.setDirtyCanvas) graph.setDirtyCanvas(true, true);
                    if (app.canvas?.setDirty) app.canvas.setDirty(true, true);
                    document.dispatchEvent(new CustomEvent("litegraph:canvas", { detail: { subType: "before-change" } }));
                    document.dispatchEvent(new CustomEvent("litegraph:canvas", { detail: { subType: "after-change" } }));
                    if (typeof graph?.afterChange === "function") {
                        try { graph.afterChange(node); } catch (e) {}
                    }
                });
            };

            const buildStoreJson = () => {
                const noPrefixColors = ["none", "silver", "gold", "black", "white"];
                const formattedColors = (data.selected_colors || []).map(c => {
                    if (data.selected_prefix && !noPrefixColors.includes(c)) {
                        return data.selected_prefix + " " + c;
                    }
                    return c;
                });
                if (formattedColors.length === 1 && formattedColors[0] !== "none") {
                    data.final_color_prompt_string = "The outfit is " + formattedColors[0];
                } else if (formattedColors.length === 2) {
                    data.final_color_prompt_string = "The outfit is " + formattedColors[0] + " and " + formattedColors[1];
                } else {
                    data.final_color_prompt_string = "";
                }
                return JSON.stringify(data);
            };

            const save = () => {
                const json = buildStoreJson();
                if (store) {
                    const prev = store.value;
                    store.value = json;
                    if (store.inputEl) store.inputEl.value = json;
                    if (!suppressNotify && prev !== json) {
                        if (typeof store.callback === "function") {
                            try { store.callback(json); } catch (e) {}
                        }
                        if (typeof node.onWidgetChanged === "function") {
                            try { node.onWidgetChanged(store.name, json, prev, store); } catch (e) {}
                        }
                        notifyWorkflowChanged();
                    }
                } else {
                    notifyWorkflowChanged();
                }
            };

            if (store) store.serializeValue = async () => buildStoreJson();

            const migrateSlots = (src) => {
                if (!src || typeof src !== "object") return src;
                let changed = false;

                days.forEach(day => {
                    Object.entries(SLOT_RENAME).forEach(([oldSlot, newSlot]) => {
                        const oldKey = `${day}_${oldSlot}`;
                        const newKey = `${day}_${newSlot}`;
                        if (src[oldKey] != null && src[newKey] == null) {
                            src[newKey] = src[oldKey];
                            changed = true;
                        }
                        const oldLabel = oldKey + "_label";
                        const newLabel = newKey + "_label";
                        if (src[oldLabel] != null && src[newLabel] == null) {
                            src[newLabel] = src[oldLabel];
                            changed = true;
                        }
                        delete src[oldKey];
                        delete src[oldLabel];
                    });
                });

                if (src.selected_key) {
                    const m = String(src.selected_key).match(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)_(.+)$/);
                    if (m && SLOT_RENAME[m[2]]) {
                        src.selected_key = `${m[1]}_${SLOT_RENAME[m[2]]}`;
                        changed = true;
                    }
                }

                data = src;
                if (changed) save();
                return src;
            };

            data = migrateSlots(data);
            ensureDataDefaults();

            const bTxt = topEl.querySelector("#wl-base");
            const eTxt = topEl.querySelector("#wl-end");
            const btnLight = topEl.querySelector("#btn-prefix-light");
            const btnDeep = topEl.querySelector("#btn-prefix-deep");
            const colorBtns = topEl.querySelectorAll(".color-select-btn");
            const cells = gridEl.querySelectorAll(".calendar-cell");

            const expandPrompt = (el) => {
                const parent = el.parentElement;
                el.addEventListener("focus", () => {
                    if (parent) {
                        parent.style.position = "relative";
                        parent.style.overflow = "visible";
                        parent.style.zIndex = "20";
                    }
                    el.style.position = "absolute";
                    el.style.top = "0";
                    el.style.left = "0";
                    el.style.width = "100%";
                    el.style.height = "140px";
                    el.style.zIndex = "30";
                    el.style.fontSize = "22px";
                    el.style.lineHeight = "1.3";
                    el.style.padding = "8px";
                    el.style.background = "#111212";
                    el.style.border = "2px solid #ff9a00";
                    el.style.boxShadow = "0 4px 15px rgba(0, 0, 0, 0.8)";
                });
                el.addEventListener("blur", () => {
                    el.style.position = "relative";
                    el.style.top = "auto";
                    el.style.left = "auto";
                    el.style.width = "100%";
                    el.style.height = "40px";
                    el.style.zIndex = "1";
                    el.style.fontSize = "13px";
                    el.style.lineHeight = "normal";
                    el.style.padding = "4px";
                    el.style.background = "#181919";
                    el.style.border = "1px solid #444";
                    el.style.boxShadow = "none";
                    if (parent) parent.style.zIndex = "auto";
                });
            };

            const updatePrefixHighlights = () => {
                const disabled = isNoneColor();
                const apply = (btn, name) => {
                    if (!btn) return;
                    const active = !disabled && data.selected_prefix === name;
                    btn.disabled = disabled;
                    btn.style.opacity = disabled ? "0.35" : "1";
                    btn.style.cursor = disabled ? "not-allowed" : "pointer";
                    btn.style.borderColor = active ? "#ff9a00" : "#444";
                    btn.style.color = active ? "#fff" : "#ccc";
                    btn.style.background = active ? "rgba(255,154,0,0.25)" : "#232424";
                };
                apply(btnLight, "light");
                apply(btnDeep, "deep");
            };

            const updateColorHighlights = () => {
                colorBtns.forEach(btn => {
                    const cName = btn.getAttribute("data-color");
                    const on = data.selected_colors.includes(cName);
                    btn.style.borderColor = on ? "#ff9a00" : "#444";
                    btn.style.boxShadow = on ? "0 0 8px rgba(255,154,0,0.5)" : "none";
                });
            };

            const updateCalendarHighlights = () => {
                cells.forEach(cell => {
                    const key = cell.getAttribute("data-day") + "_" + cell.getAttribute("data-slot");
                    const labelKey = key + "_label";
                    const labelInput = cell.querySelector(".cell-label-input");
                    const bgLabel = cell.querySelector(".custom-bg-label");
                    const noPromptStatus = cell.querySelector(".custom-no-prompt-status");
                    const tx = cell.querySelector(".cell-prompt-input");
                    const labelText = (data[labelKey] || "").trim();
                    const promptText = (data[key] || "").trim();
                    const hasLabel = labelText !== "";
                    const hasPrompt = promptText !== "";

                    if (key === data.selected_key) {
                        cell.style.borderColor = STYLES.selectedBorder;
                        cell.style.backgroundColor = STYLES.selectedBg;
                        if (labelInput) labelInput.style.display = "block";
                        if (tx) tx.style.display = "block";
                        if (bgLabel) bgLabel.style.display = "none";
                        if (noPromptStatus) noPromptStatus.style.display = "none";
                    } else {
                        cell.style.borderColor = "#444";
                        cell.style.backgroundColor = "#232424";
                        if (labelInput) labelInput.style.display = "none";
                        if (tx) tx.style.display = "none";
                        if (hasLabel) {
                            if (bgLabel) {
                                bgLabel.textContent = labelText;
                                bgLabel.style.display = "block";
                            }
                            if (noPromptStatus) {
                                noPromptStatus.textContent = t.noPrompt;
                                noPromptStatus.style.display = hasPrompt ? "none" : "block";
                            }
                        } else if (hasPrompt) {
                            if (bgLabel) bgLabel.style.display = "none";
                            if (noPromptStatus) {
                                noPromptStatus.textContent = promptText.length > 50 ? promptText.slice(0, 50) + "…" : promptText;
                                noPromptStatus.style.display = "block";
                            }
                        } else {
                            if (bgLabel) bgLabel.style.display = "none";
                            if (noPromptStatus) noPromptStatus.style.display = "none";
                        }
                    }
                });
            };

            const applyDataToUi = () => {
                ensureDataDefaults();
                if (bTxt) bTxt.value = data.base_prompt || "masterpiece, best quality, fantasy theme,";
                if (eTxt) eTxt.value = data.end_prompt || "detailed background, volumetric light";
                cells.forEach(cell => {
                    const key = cell.getAttribute("data-day") + "_" + cell.getAttribute("data-slot");
                    const labelKey = key + "_label";
                    const labelInput = cell.querySelector(".cell-label-input");
                    const bgLabel = cell.querySelector(".custom-bg-label");
                    const tx = cell.querySelector(".cell-prompt-input");
                    if (tx) tx.value = data[key] || "";
                    if (labelInput) labelInput.value = data[labelKey] || "";
                    if (bgLabel) bgLabel.textContent = data[labelKey] || "";
                });
                updatePrefixHighlights();
                updateColorHighlights();
                updateCalendarHighlights();
            };

            if (bTxt) {
                bTxt.value = data.base_prompt || "masterpiece, best quality, fantasy theme,";
                bTxt.addEventListener("input", (e) => { data.base_prompt = e.target.value; save(); });
                expandPrompt(bTxt);
            }
            if (eTxt) {
                eTxt.value = data.end_prompt || "detailed background, volumetric light";
                eTxt.addEventListener("input", (e) => { data.end_prompt = e.target.value; save(); });
                expandPrompt(eTxt);
            }

            if (btnLight) {
                btnLight.addEventListener("click", () => {
                    if (isNoneColor()) return;
                    data.selected_prefix = data.selected_prefix === "light" ? "" : "light";
                    save();
                    updatePrefixHighlights();
                });
            }
            if (btnDeep) {
                btnDeep.addEventListener("click", () => {
                    if (isNoneColor()) return;
                    data.selected_prefix = data.selected_prefix === "deep" ? "" : "deep";
                    save();
                    updatePrefixHighlights();
                });
            }

            colorBtns.forEach(btn => {
                const cName = btn.getAttribute("data-color");
                btn.addEventListener("click", () => {
                    if (cName === "none") {
                        data.selected_colors = ["none"];
                        data.selected_prefix = "";
                    } else {
                        if (data.selected_colors.includes("none")) data.selected_colors = [];
                        const idx = data.selected_colors.indexOf(cName);
                        if (idx > -1) {
                            data.selected_colors.splice(idx, 1);
                            if (data.selected_colors.length === 0) {
                                data.selected_colors = ["none"];
                                data.selected_prefix = "";
                            }
                        } else {
                            if (data.selected_colors.length >= 2) data.selected_colors.shift();
                            data.selected_colors.push(cName);
                        }
                    }
                    save();
                    updateColorHighlights();
                    updatePrefixHighlights();
                });
            });

            cells.forEach(cell => {
                const key = cell.getAttribute("data-day") + "_" + cell.getAttribute("data-slot");
                const labelKey = key + "_label";
                const labelInput = cell.querySelector(".cell-label-input");
                const bgLabel = cell.querySelector(".custom-bg-label");
                const tx = cell.querySelector(".cell-prompt-input");

                if (tx) tx.value = data[key] || "";
                if (labelInput) labelInput.value = data[labelKey] || "";
                if (bgLabel) bgLabel.textContent = data[labelKey] || "";

                if (tx) {
                    tx.addEventListener("input", (e) => {
                        data[key] = e.target.value;
                        save();
                        updateCalendarHighlights();
                    });
                    tx.addEventListener("focus", () => {
                        tx.style.position = "absolute";
                        tx.style.bottom = "0";
                        tx.style.left = "0";
                        tx.style.width = "600px";
                        tx.style.height = "300px";
                        tx.style.minHeight = "300px";
                        tx.style.zIndex = "1000";
                        tx.style.boxShadow = "0 4px 15px rgba(0, 0, 0, 0.8)";
                        tx.style.background = "#111212";
                        tx.style.border = "2px solid #ff9a00";
                        tx.style.fontSize = "22px";
                        tx.style.padding = "12px";
                    });
                    tx.addEventListener("blur", () => {
                        tx.style.position = "relative";
                        tx.style.bottom = "auto";
                        tx.style.left = "auto";
                        tx.style.width = "100%";
                        tx.style.height = "24px";
                        tx.style.minHeight = "24px";
                        tx.style.zIndex = "1";
                        tx.style.boxShadow = "none";
                        tx.style.background = "rgba(0, 0, 0, 0.4)";
                        tx.style.border = "1px solid #555";
                        tx.style.fontSize = "12px";
                        tx.style.padding = "2px 3px";
                    });
                }

                if (labelInput) {
                    labelInput.addEventListener("input", (e) => {
                        data[labelKey] = e.target.value;
                        if (bgLabel) bgLabel.textContent = e.target.value;
                        save();
                        updateCalendarHighlights();
                    });
                }

                const handleSelect = () => {
                    if (data.selected_key !== key) {
                        data.selected_key = key;
                        save();
                        updateCalendarHighlights();
                    }
                };
                cell.addEventListener("click", handleSelect);
                if (labelInput) labelInput.addEventListener("focus", handleSelect);
                if (tx) tx.addEventListener("focus", handleSelect);
            });

            updatePrefixHighlights();
            updateColorHighlights();
            updateCalendarHighlights();

            if (!data.base_prompt && bTxt) data.base_prompt = bTxt.value;
            if (!data.end_prompt && eTxt) data.end_prompt = eTxt.value;
            if (store && (store.value == null || store.value === "")) save();

            const widget = node.addDOMWidget("weekly_calendar_ui", "custom", containerEl, {
                serialize: false,
                getValue: () => buildStoreJson(),
                setValue: (v) => {
                    if (v == null || v === "") return;
                    try {
                        const parsed = typeof v === "string" ? JSON.parse(v) : v;
                        if (parsed && typeof parsed === "object") {
                            data = parsed;
                            applyDataToUi();
                        }
                    } catch (e) {}
                }
            });
            widget.serialize = false;
            if (widget?.element) {
                widget.element.style.setProperty("width", "100%", "important");
                widget.element.style.setProperty("margin", "0 auto", "important");
                widget.element.style.setProperty("box-sizing", "border-box", "important");
                widget.element.style.setProperty("overflow", "visible", "important");
            }
            widget.computeSize = function () {
                return [Math.max(720, (node.size && node.size[0]) || nodeW), widgetH];
            };

            const origOnConfigure = node.onConfigure;
            node.onConfigure = function (info) {
                if (origOnConfigure) origOnConfigure.apply(this, arguments);
                const w = Math.max(720, (this.size && this.size[0]) || nodeW);
                const h = Math.max(nodeH, (this.size && this.size[1]) || nodeH);
                this.setSize([w, h]);
                const restored = migrateSlots(readStoreObject());
                if (restored && Object.keys(restored).length) {
                    data = restored;
                    applyDataToUi();
                }
            };

            suppressNotify = false;
        };
    }
});

/**
 * Label-selection registration for the List/Batch nodes, duplicated
 * here on purpose (2026-12-12 real-screen finding): this calendar
 * file's new content was applied by the frontend while the new
 * weekly_prompt_list.js / weekly_prompt_batch.js contents were not,
 * leaving Batch without mode or its label view even after a hard
 * reload. Registering from here too means the view attaches as long
 * as any one of the three files is fresh.
 *
 * Dynamic import with a version query, not a static import:
 * - the query bypasses a stale cached copy of the label-select file;
 * - if the import fails anyway, the calendar extension above stays
 *   alive instead of the whole file failing to load.
 * Bump the version when weekly_prompt_label_select.js changes in a
 * way that must reach browsers holding a cached copy. That file
 * also self-registers as an extension entry; the registry guard
 * inside it keeps this second path from double-registering.
 */
import("./weekly_prompt_label_select.js?v=20261212n")
    .then((m) => m.registerLabelSelectExtension(
        "ComfyUI.weekly_prompt_label_select_v2"))
    .catch((e) => console.warn(
        "[WeeklyPromptCalender] label-select view not loaded:", e));