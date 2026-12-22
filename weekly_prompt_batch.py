"""Batch generation node for WeeklyPromptCalender.

Designed for manual use in the ComfyUI graph: pick a day and slots, and
one queue run generates every selected cell, ``images_per_slot`` times
each. See BATCH_SPEC.md for the full spec.

Expands the calendar into per-image prompt / filename / seed lists
(plus per-image ``labels`` / ``cell_keys`` for the LoRA switch,
appended in stage 2). The list outputs are always the same length
(``count``). ComfyUI zips
equal-length list inputs and runs each downstream node once per element,
so ``prompts`` -> CLIPTextEncode, ``seeds`` -> KSampler and
``filenames`` -> SaveImage (filename_prefix) together produce one image
per list element.

Seeds are chosen by the user (``seed_mode``):
- ``random``: a fresh random seed per image on every run.
- ``fixed``: sequential seeds starting at ``base_seed`` (reproducible).
"""

import random

from .weekly_prompt_calendar import _load
from .weekly_prompt_list import (
    DAYS,
    MODES,
    SLOT_NUMBERS,
    _compose,
    _filename,
    _selected_keys,
)

MAX_IMAGES_PER_SLOT = 8
MAX_SEED = 0xFFFFFFFFFFFFFFFF
SEED_MODES = ("random", "fixed")


def _parse_slots(raw):
    """Parse a comma-separated slot list like "1,2,5,8".

    Returns a list of slot numbers in week order, or None for "all slots".
    Invalid tokens (non-numeric, out of 1..10, duplicates) are ignored
    with a console warning; the run itself is not stopped.
    """
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None

    picked = []
    for token in text.split(","):
        token = token.strip()
        if not token:
            continue
        try:
            number = int(token)
        except ValueError:
            print(f"[Weekly Prompt Batch] slots を無視しました: {token!r} は数字ではありません")
            continue
        if number not in SLOT_NUMBERS:
            print(f"[Weekly Prompt Batch] slots を無視しました: {number} は 1〜10 の範囲外です")
            continue
        if number not in picked:
            picked.append(number)
    picked.sort()
    return picked if picked else None


def _make_seeds(seed_mode, base_seed, total):
    """Build ``total`` seeds according to ``seed_mode``.

    ``fixed``: base_seed, base_seed+1, ... wrapping at 2**64.
    ``random``: random values in 0..2**64-1, unique within this run.
    Unknown modes fall back to ``random`` so a stale workflow saved with
    a different mode name still produces varied images.
    """
    if seed_mode == "fixed":
        return [(base_seed + i) % (MAX_SEED + 1) for i in range(total)]
    seeds = []
    seen = set()
    while len(seeds) < total:
        value = random.randint(0, MAX_SEED)
        if value in seen:
            continue
        seen.add(value)
        seeds.append(value)
    return seeds


class WeeklyPromptBatch:
    """Expand selected calendar cells into batch-generation lists."""

    CATEGORY = "prompt"
    FUNCTION = "batch"
    # labels / cell_keys were appended in stage 2 of the LoRA
    # switch (per-cell switching); appending outputs keeps
    # existing workflows' connections intact.
    RETURN_TYPES = ("STRING", "STRING", "INT", "INT", "STRING", "STRING")
    RETURN_NAMES = ("prompts", "filenames", "seeds", "count",
                    "labels", "cell_keys")
    OUTPUT_IS_LIST = (True, True, True, False, True, True)

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "calendar_data": ("STRING", {"forceInput": True, "multiline": True}),
                "day": (["All"] + list(DAYS), {"default": "All"}),
                "slots": ("STRING", {"default": "", "multiline": False}),
                "images_per_slot": (
                    "INT",
                    {"default": 4, "min": 1, "max": MAX_IMAGES_PER_SLOT},
                ),
                "seed_mode": (list(SEED_MODES), {"default": "random"}),
                "base_seed": ("INT", {"default": 0, "min": 0, "max": MAX_SEED}),
                "include_empty": ("BOOLEAN", {"default": False}),
            },
            # Appended as optional so legacy workflows keep their widget
            # order. mode="all": whole week. mode="day": the
            # label-selected cells of one weekday (selected_cells,
            # written by the JS view; unset = every cell of that day).
            # The manual `slots` filter still applies on top.
            "optional": {
                "mode": (list(MODES), {"default": "all"}),
                "selected_cells": ("STRING", {"default": "", "multiline": False}),
            },
        }

    @classmethod
    def IS_CHANGED(cls, calendar_data=None, day="All", slots="",
                   images_per_slot=4, seed_mode="random", base_seed=0,
                   include_empty=False, mode=None, selected_cells=""):
        # In random mode the output differs on every run, so report the
        # node as always changed; otherwise ComfyUI would reuse the
        # cached seed list and regenerate the same images. NaN never
        # equals itself, which is the conventional "always changed"
        # marker. In fixed mode the inputs fully determine the output,
        # so normal caching applies.
        if seed_mode == "fixed":
            return (calendar_data, day, slots, images_per_slot,
                    seed_mode, base_seed, include_empty,
                    mode, selected_cells)
        return float("NaN")

    def batch(self, calendar_data, day="All", slots="",
              images_per_slot=4, seed_mode="random", base_seed=0,
              include_empty=False, mode=None, selected_cells=""):
        data = _load(calendar_data)
        slot_numbers = _parse_slots(slots)
        keys = _selected_keys(data, mode, day, include_empty,
                              selected_cells, slot_numbers=slot_numbers)

        prompts = []
        filenames = []
        labels = []
        cell_keys = []
        for key in keys:
            cell = (data.get(key) or "").strip()
            prompt = _compose(data, cell)
            filename = _filename(key, data)
            label = (data.get(key + "_label") or "").strip()
            for _ in range(images_per_slot):
                prompts.append(prompt)
                filenames.append(filename)
                labels.append(label)
                cell_keys.append(key)

        if not prompts:
            raise ValueError(
                "Weekly Prompt Batch: 対象のセルがありません。"
                "day / slots / include_empty を確認してください。"
            )
        seeds = _make_seeds(seed_mode, base_seed, len(prompts))
        return (prompts, filenames, seeds, len(prompts), labels, cell_keys)


NODE_CLASS_MAPPINGS = {
    "WeeklyPromptBatch": WeeklyPromptBatch,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "WeeklyPromptBatch": "Weekly Prompt Batch",
}
