/**
 * Display language for WeeklyPromptCalender (Calendar / List / Batch).
 *
 * The view follows the ComfyUI system language (2026-12-12:
 * "システムの言語に合う表示なの？" "だめやろ"): Japanese UI gets
 * Japanese labels, everything else gets English. There was no
 * existing locales/ or i18n mechanism in this project, so this one
 * shared module is the single place both view files read from --
 * do not copy the dictionary into the view files.
 *
 * Detection order:
 *   1. ComfyUI's own locale setting "Comfy.Locale"
 *      (new settings API app.extensionManager.setting.get, then the
 *      legacy app.ui.settings.getSettingValue). An explicit value
 *      such as "ja" / "en" / "zh" decides on its own: "ja*" is
 *      Japanese, any other explicit language is English here.
 *   2. When the setting is unset / "auto" (ComfyUI default is
 *      auto-detect from the browser), the resolved page language
 *      (document.documentElement.lang), then navigator.language.
 *
 * Parentheses in display text are always half-width () in both
 * languages (2026-12-12: "半角カッコ" "全部だよ全部"). The active
 * mode switch carries the same checkbox glyph as the cells
 * (☑ active / ☐ inactive) at the front of its label
 * (2026-12-12: "文頭にチェックマークで、形を統一して"),
 * not a suffix word.
 *
 * Only display strings live here. Stored values (day keys "Mon",
 * colour names, mode "all"/"day", prompt text) never change with
 * the display language.
 */

export const STRINGS = {
    ja: {
        // List / Batch header. Keep these short: a long initial
        // mode label was pulling on the node's initial width
        // (2026-12-12: "モード表示の初期に、ながいのが出て、それが
        // 幅に影響してるみたい").
        modeAll: "全部一括",
        modeDay: (day) => `曜日セル(${day})`,
        bulkAll: "☐ 全部一括",
        bulkAllActive: "☑ 全部一括",
        bulkDay: "☐ 曜日セル",
        bulkDayActive: "☑ 曜日セル",
        color: "色",
        colorNone: "なし",
        selectedCells: "選択セル",
        totalToGenerate: "生成総数",
        totalBatch: (cells, per) => `生成総数(${cells}セル × ${per}枚)`,
        // List / Batch body
        filled: (n) => `入力済み ${n} / 10`,
        toGenerate: (n) => `生成対象 ${n}`,
        empty: (n) => `空白 ${n}`,
        selectWeekday: "曜日(day)を選んでください。",
        slot: (n) => `スロット ${n}`,
        noPrompt: "プロンプトなし",
        noPromptNotSelectable: "プロンプトなし(選択不可)",
        days: { Mon: "月", Tue: "火", Wed: "水", Thu: "木", Fri: "金", Sat: "土", Sun: "日" },
        // Calendar
        basePrompt: "ベースプロンプト",
        basePromptNote: "(共通／品質)",
        basePromptPlaceholder: "例：masterpiece, best quality, fantasy theme,",
        colorSelect: "色の選択",
        colorSelectNote: "(衣装／最大2色)",
        colorIntensity: "色の濃さ",
        colorIntensityNote: "(接頭辞／薄め・濃いめ)",
        prefixLight: "薄め",
        prefixDeep: "濃いめ",
        endPrompt: "エンドプロンプト",
        endPromptNote: "(背景／照明)",
        endPromptPlaceholder: "例：detailed background, volumetric light",
        calendar: "カレンダー",
        calendarNote: "(週間スケジュール)",
        labelPlaceholder: "ラベル",
        promptPlaceholder: "プロンプト…",
        colors: {
            none: "なし", silver: "銀", red: "赤", aqua: "アクア",
            green: "緑", gold: "金", pink: "ピンク", orange: "オレンジ",
            purple: "紫", yellow: "黄", blue: "青", brown: "茶",
            gray: "灰", black: "黒", white: "白",
        },
    },
    en: {
        modeAll: "All cells",
        modeDay: (day) => `Weekday (${day})`,
        bulkAll: "☐ All cells",
        bulkAllActive: "☑ All cells",
        bulkDay: "☐ Weekday",
        bulkDayActive: "☑ Weekday",
        color: "Color",
        colorNone: "None",
        selectedCells: "Selected cells",
        totalToGenerate: "Total to generate",
        totalBatch: (cells, per) => `Total to generate (${cells} cells × ${per} images)`,
        filled: (n) => `Filled ${n} / 10`,
        toGenerate: (n) => `To generate ${n}`,
        empty: (n) => `Empty ${n}`,
        selectWeekday: "Select a weekday (day).",
        slot: (n) => `Slot ${n}`,
        noPrompt: "No prompt",
        noPromptNotSelectable: "No prompt (not selectable)",
        days: { Mon: "Mon", Tue: "Tue", Wed: "Wed", Thu: "Thu", Fri: "Fri", Sat: "Sat", Sun: "Sun" },
        basePrompt: "Base Prompt",
        basePromptNote: "(Global / Quality)",
        basePromptPlaceholder: "e.g. masterpiece, best quality, fantasy theme,",
        colorSelect: "Color Select",
        colorSelectNote: "(Outfit / Max 2 colors)",
        colorIntensity: "Color Intensity",
        colorIntensityNote: "(Prefix / Light or Deep)",
        prefixLight: "Light",
        prefixDeep: "Deep",
        endPrompt: "End Prompt",
        endPromptNote: "(Background / Lighting)",
        endPromptPlaceholder: "e.g. detailed background, volumetric light",
        calendar: "Calendar",
        calendarNote: "(Weekly Schedule)",
        labelPlaceholder: "Label",
        promptPlaceholder: "Prompt...",
        colors: {
            none: "None", silver: "Silver", red: "Red", aqua: "Aqua",
            green: "Green", gold: "Gold", pink: "Pink", orange: "Orange",
            purple: "Purple", yellow: "Yellow", blue: "Blue", brown: "Brown",
            gray: "Gray", black: "Black", white: "White",
        },
    },
};

function localeFromValue(value) {
    if (value == null) return null;
    const v = String(value).trim().toLowerCase();
    if (!v || v === "auto") return null;
    return v.startsWith("ja") ? "ja" : "en";
}

/**
 * Resolve "ja" | "en" from the ComfyUI app object (either settings
 * API), falling back to the page / browser language. `fallbackLang`
 * is injectable for tests; in the browser it defaults to the
 * document language, then navigator.language.
 */
export function detectLocale(appLike, fallbackLang) {
    try {
        const get = appLike?.extensionManager?.setting?.get;
        if (typeof get === "function") {
            const locale = localeFromValue(
                get.call(appLike.extensionManager.setting, "Comfy.Locale"));
            if (locale) return locale;
        }
    } catch (e) { /* fall through to the legacy API */ }
    try {
        const get = appLike?.ui?.settings?.getSettingValue;
        if (typeof get === "function") {
            const locale = localeFromValue(
                get.call(appLike.ui.settings, "Comfy.Locale"));
            if (locale) return locale;
        }
    } catch (e) { /* fall through to the browser language */ }
    let fallback = fallbackLang;
    if (fallback === undefined && typeof document !== "undefined") {
        fallback = document.documentElement?.lang;
    }
    if (!fallback && typeof navigator !== "undefined") {
        fallback = navigator.language;
    }
    return localeFromValue(fallback) === "ja" ? "ja" : "en";
}

export function stringsFor(locale) {
    return STRINGS[locale] || STRINGS.en;
}

export function currentStrings(appLike) {
    return stringsFor(detectLocale(appLike));
}
