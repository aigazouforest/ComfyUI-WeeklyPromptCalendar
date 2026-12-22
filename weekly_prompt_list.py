import json
import re

from .weekly_prompt_calendar import _color_text, _load

DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
SLOT_NUMBERS = range(1, 11)
MODES = ("all", "day")
_CELL_KEY_RE = re.compile(r"^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)_([1-9]|10)$")


def _parse_selected_cells(raw):
    """Parse the label-selection state written by the JS view.

    Returns None when unset (empty / missing), meaning "every cell is
    selected" -- the initial state, and the legacy behaviour for
    workflows saved before label selection existed. An explicit empty
    list stays an empty set so the caller can stop with an error
    instead of silently generating nothing. Accepts a JSON list of
    cell keys (``["Mon_1", "Mon_3"]``) or a comma-separated string.
    Invalid keys are ignored.
    """
    if raw is None:
        return None
    if isinstance(raw, (list, tuple, set)):
        items = list(raw)
    else:
        text = str(raw).strip()
        if not text:
            return None
        try:
            parsed = json.loads(text)
        except json.JSONDecodeError:
            parsed = None
        if isinstance(parsed, list):
            items = parsed
        else:
            items = text.split(",")
    return {
        str(item).strip()
        for item in items
        if _CELL_KEY_RE.match(str(item).strip())
    }


def _resolve_mode(mode, day):
    """Decide the effective mode, keeping legacy workflows working.

    Workflows saved before ``mode`` existed have no mode value; for
    them a specific ``day`` meant "that day only" and ``All`` meant
    the whole week, so infer the mode from ``day``.
    """
    if mode in MODES:
        return mode
    return "day" if day in DAYS else "all"


def _selected_keys(data, mode, day, include_empty, selected_cells,
                   slot_numbers=None):
    """Return the ordered cell keys to generate.

    ``all`` mode: every (non-empty) cell of the week, Mon_1..Sun_10.
    ``day`` mode: the label-selected cells of one weekday, slot order.
    ``slot_numbers`` (Batch's manual slot filter) intersects either.
    Raises ValueError when label selection is explicitly empty, or
    when day mode has no weekday chosen.
    """
    effective = _resolve_mode(mode, day)
    selected = _parse_selected_cells(selected_cells)
    if effective == "day":
        if day not in DAYS:
            raise ValueError(
                "Weekly Prompt: 曜日セル一括生成では曜日を選んでください"
                f"(day={day!r})。"
            )
        if selected is not None and not selected:
            raise ValueError(
                "Weekly Prompt: ラベルが1つも選択されていません。"
                "生成するセルを選択してください。"
            )
        days = (day,)
    else:
        days = DAYS

    keys = []
    for day_name in days:
        for slot in SLOT_NUMBERS:
            if slot_numbers is not None and slot not in slot_numbers:
                continue
            key = f"{day_name}_{slot}"
            if effective == "day" and selected is not None \
                    and key not in selected:
                continue
            cell = (data.get(key) or "").strip()
            if not cell and not include_empty:
                continue
            keys.append(key)
    return keys


def _color_text_for_list(data):
    # Original design: a color string finalized on the JS side wins;
    # only fall back to the parent node's rule when it is absent.
    finalized = (data.get("final_color_prompt_string") or "").strip()
    if finalized:
        return finalized
    return _color_text(data)


def _compose(data, cell_text):
    parts = [
        (data.get("base_prompt") or "").strip(),
        _color_text_for_list(data),
        (cell_text or "").strip(),
        (data.get("end_prompt") or "").strip(),
    ]
    return ", ".join(p for p in parts if p)


def _filename(key, data):
    label = (data.get(key + "_label") or "").strip()
    # LoRA switch tags ([lora:...]) are instructions, not part of the
    # display name; keep them out of saved file names. Imported here
    # to avoid a module cycle (the switch module imports _load).
    from .weekly_prompt_lora_switch import strip_lora_tags

    label = strip_lora_tags(label)
    label = re.sub(r"\s+", "_", label)
    label = re.sub(r"[^\w\-]", "", label)
    return f"{key}_{label}" if label else key


class WeeklyPromptList:
    """Expansion of the calendar into per-cell prompt lists.

    Connect the main node's ``calendar_data`` output here. ``prompts`` and
    the parallel ``filenames`` are list outputs, so a single queue run
    generates every matching cell in week order (Mon_1 .. Sun_10).

    ``mode="all"`` generates the whole week; ``mode="day"`` generates
    the label-selected cells of one weekday (``selected_cells``, written
    by the JS view; unset means every cell of that day). ``mode`` and
    ``selected_cells`` are optional inputs appended after the legacy
    ones so workflows saved before they existed keep their widget
    order and behaviour.
    """

    CATEGORY = "prompt"
    FUNCTION = "expand"
    # labels / cell_keys were appended in stage 2 of the LoRA
    # switch (per-cell switching); appending outputs keeps
    # existing workflows' connections intact.
    RETURN_TYPES = ("STRING", "STRING", "INT", "STRING", "STRING")
    RETURN_NAMES = ("prompts", "filenames", "count", "labels", "cell_keys")
    OUTPUT_IS_LIST = (True, True, False, True, True)

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "calendar_data": ("STRING", {"forceInput": True, "multiline": True}),
                "day": (["All"] + list(DAYS), {"default": "All"}),
                "include_empty": ("BOOLEAN", {"default": False}),
            },
            "optional": {
                "mode": (list(MODES), {"default": "all"}),
                "selected_cells": ("STRING", {"default": "", "multiline": False}),
            },
        }

    def expand(self, calendar_data, day="All", include_empty=False,
               mode=None, selected_cells=""):
        data = _load(calendar_data)
        keys = _selected_keys(data, mode, day, include_empty, selected_cells)

        prompts = []
        filenames = []
        labels = []
        for key in keys:
            cell = (data.get(key) or "").strip()
            prompts.append(_compose(data, cell))
            filenames.append(_filename(key, data))
            labels.append((data.get(key + "_label") or "").strip())
        return (prompts, filenames, len(prompts), labels, list(keys))


NODE_CLASS_MAPPINGS = {
    "WeeklyPromptList": WeeklyPromptList,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "WeeklyPromptList": "Weekly Prompt List",
}
