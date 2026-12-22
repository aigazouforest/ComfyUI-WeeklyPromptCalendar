"""Label-driven LoRA switch nodes for Weekly Prompt Calendar.

Reads a cell's label. LoRA tags at the end of the label turn those
LoRAs on for this generation only, in the order written; a label
without a tag passes MODEL/CLIP through unchanged.

    morning [lora:my_lora.safetensors@0.8/0.6]
    evening [lora:style_lora.safetensors@0.8/0.6] [lora:extra.safetensors@0.5/0.5]
    evening [lora:evening_set]          (combination from the name map)
    garden [lora:none]                 (explicitly off, alone only)

Strengths are ``@model/clip``; a single value applies to both, and an
omitted strength falls back to the name-map value, then to 1.0/1.0.

Multiple tags per cell, name-map combinations (a name resolving to an ordered
list of LoRAs, possibly referencing other names), and a batch node
that switches per cell for List/Batch runs. Behavior choices: no tag-count cap, a
duplicated LoRA is applied twice in written order, a strength on a
combination name is an error, name references may nest at most
MAX_NAME_DEPTH deep, and a broken cell stops the whole batch before
anything is applied. A missing LoRA file or a malformed tag stops
with an error naming the cell key, label and tag position
(stop rather than warn-and-pass). All tags are
resolved and all files checked before the first LoRA is applied, so
an error never leaves a half-applied combination.

Applying a LoRA uses the same path as ComfyUI's standard Load LoRA
node: ``folder_paths.get_full_path("loras", name)``,
``comfy.utils.load_torch_file`` and
``comfy.sd.load_lora_for_models``, stacked once per LoRA in written
order. Those imports happen lazily inside the apply step so the
label parsing stays testable without a ComfyUI install.
"""

import json
import re

from .weekly_prompt_calendar import _load

# A complete tag: [lora:NAME] or [lora:NAME@MODEL] / [lora:NAME@MODEL/CLIP].
# NAME may not contain brackets, "@" or whitespace, so file names with
# spaces must go through the name map instead.
_TAG_RE = re.compile(
    r"\[lora:(?P<name>[^\s\]@]+)"
    r"(?:@(?P<model>[0-9]*\.?[0-9]+)(?:/(?P<clip>[0-9]*\.?[0-9]+))?)?"
    r"\]"
)
# Anything that looks like an attempted tag but did not parse.
_TAG_LIKE_RE = re.compile(r"\[lora[:\]]")

DEFAULT_STRENGTH = 1.0
# Cap on nested name-map references (alias -> combination
# style chains); cycles are caught separately by the resolution stack.
MAX_NAME_DEPTH = 8

# Cache loaded LoRA state dicts by resolved path so repeated runs in
# one ComfyUI session do not reload the file every queue item.
_LORA_CACHE = {}


def strip_lora_tags(label):
    """Return the label with every well-formed LoRA tag removed.

    Used for display names and filename generation so the tag text
    never leaks into saved file names. Labels without tags are
    returned unchanged apart from surrounding whitespace.
    """
    text = _TAG_RE.sub("", label or "")
    return re.sub(r"\s+", " ", text).strip()


def _check_strengths(name, entry):
    for field in ("model", "clip"):
        value = entry.get(field)
        if value is not None and not isinstance(value, (int, float)):
            raise ValueError(
                "Weekly Prompt LoRA Switch: 対応表の"
                f"{name!r} の {field} は数値で書いてください: {value!r}。"
            )


def _validate_map_entry(name, entry):
    """Validate one name-map entry's shape (stage 1 + stage 2 forms).

    Accepted shapes: a file-name string, ``{"file": ..., "model": ..,
    "clip": ..}``, an alias ``{"name": other}``, or a combination
    list of file / name elements. Anything else stops here so a
    broken map fails loudly instead of at some later cell.
    """
    if isinstance(entry, str):
        return {"file": entry}
    if isinstance(entry, list):
        if not entry:
            raise ValueError(
                "Weekly Prompt LoRA Switch: 対応表の"
                f"{name!r} の組み合わせが空です。"
            )
        validated = []
        for index, element in enumerate(entry):
            if not isinstance(element, dict) or not (
                element.get("file") or element.get("name")
            ):
                raise ValueError(
                    "Weekly Prompt LoRA Switch: 対応表の"
                    f"{name!r} の組み合わせ {index + 1}番目には "
                    "file か name が必要です。"
                )
            _check_strengths(name, element)
            validated.append(element)
        return validated
    if isinstance(entry, dict) and (entry.get("file") or entry.get("name")):
        _check_strengths(name, entry)
        return entry
    raise ValueError(
        "Weekly Prompt LoRA Switch: 対応表の"
        f"{name!r} には file か name、または組み合わせの列が必要です。"
    )


def _parse_name_map(raw):
    """Parse the name-map widget JSON.

    Empty input means no map. Malformed JSON or broken entries stop
    with an error: silently ignoring a broken map would surface
    later as a confusing "file not found". Stage-1 entries
    (``{"名前": {"file": ..., "model": 0.8, "clip": 0.6}}`` and the
    string shorthand) keep working unchanged; stage 2 adds
    combination lists and ``{"name": ...}`` aliases.
    """
    if raw is None:
        return {}
    if isinstance(raw, dict):
        data = raw
    else:
        text = str(raw).strip()
        if not text:
            return {}
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            raise ValueError(
                "Weekly Prompt LoRA Switch: 対応表 (name_map) のJSONが"
                f"壊れています: {exc}"
            ) from exc
    if not isinstance(data, dict):
        raise ValueError(
            "Weekly Prompt LoRA Switch: 対応表 (name_map) は"
            '{"名前": {"file": "ファイル名", "model": 0.8, "clip": 0.6}} '
            "の形のJSONで書いてください。"
        )
    return {
        str(name): _validate_map_entry(str(name), entry)
        for name, entry in data.items()
    }


def _strengths(tag_model, tag_clip, map_model, map_clip):
    """Resolve model/clip strengths: tag, then name map, then 1.0."""
    if tag_model is not None:
        model_strength = float(tag_model)
        clip_strength = (
            float(tag_clip) if tag_clip is not None else model_strength
        )
    else:
        model_strength = (
            float(map_model) if map_model is not None else DEFAULT_STRENGTH
        )
        clip_strength = (
            float(map_clip) if map_clip is not None else model_strength
        )
    return model_strength, clip_strength


def _resolve_name(name, tag_model, tag_clip, name_map, stack, depth):
    """Resolve one tag name to an ordered list of instructions.

    ``stack`` holds the names currently being expanded (cycle
    detection) and ``depth`` the nesting level. A combination expands
    in place, in list order, at the tag's position.
    """
    if name in stack:
        chain = " -> ".join(stack + (name,))
        raise ValueError(
            "Weekly Prompt LoRA Switch: 対応表の名前参照が"
            f"循環しています: {chain}。"
        )
    if depth > MAX_NAME_DEPTH:
        raise ValueError(
            "Weekly Prompt LoRA Switch: 対応表の名前参照が"
            f"深すぎます (上限 {MAX_NAME_DEPTH}): {name!r}。"
        )

    entry = name_map.get(name)
    if entry is None:
        if "." in name:
            # Looks like a file name (has an extension): use as-is.
            model_strength, clip_strength = _strengths(
                tag_model, tag_clip, None, None
            )
            return [{
                "file": name,
                "model": model_strength,
                "clip": clip_strength,
            }]
        raise ValueError(
            "Weekly Prompt LoRA Switch: "
            f"{name!r} は対応表 (name_map) に無く、ファイル名にも"
            "見えません。対応表へ追加するか、拡張子つきの"
            "ファイル名で書いてください。"
        )

    if isinstance(entry, list):
        instructions = []
        for element in entry:
            if element.get("name"):
                instructions.extend(_resolve_name(
                    element["name"], None, None, name_map,
                    stack + (name,), depth + 1,
                ))
            else:
                model_strength, clip_strength = _strengths(
                    None, None, element.get("model"), element.get("clip")
                )
                instructions.append({
                    "file": element["file"],
                    "model": model_strength,
                    "clip": clip_strength,
                })
    elif entry.get("name") and not entry.get("file"):
        instructions = _resolve_name(
            entry["name"], None, None, name_map,
            stack + (name,), depth + 1,
        )
    else:
        model_strength, clip_strength = _strengths(
            None, None, entry.get("model"), entry.get("clip")
        )
        instructions = [{
            "file": entry["file"],
            "model": model_strength,
            "clip": clip_strength,
        }]

    if tag_model is not None:
        # A strength written on the tag overrides a single LoRA's
        # map strengths (stage 1). On a combination it has no single
        # meaning, so it stops instead of guessing a multiplier
        # (stage-2 provisional choice).
        if len(instructions) != 1:
            raise ValueError(
                "Weekly Prompt LoRA Switch: 組み合わせの名前 "
                f"{name!r} へ強度は書けません。強度は対応表の"
                "組み合わせ側か、個別のタグで指定してください。"
            )
        model_strength, clip_strength = _strengths(
            tag_model, tag_clip, None, None
        )
        instructions[0] = {
            "file": instructions[0]["file"],
            "model": model_strength,
            "clip": clip_strength,
        }
    return instructions


def parse_label_loras(label, name_map=None):
    """Parse one cell label into an ordered LoRA instruction list.

    Returns None when the label has no tag (LoRA off, pass through),
    the string "none" for a lone explicit ``[lora:none]``, or a list
    of ``{"file": ..., "model": float, "clip": float}`` in written
    order (duplicates kept). Raises ValueError for a malformed tag,
    ``[lora:none]`` combined with other tags, an unresolvable name,
    a cyclic or too-deep name reference, or a strength written on a
    combination name. Errors name the tag position.
    """
    text = label or ""
    tags = list(_TAG_RE.finditer(text))
    # A "[lora" fragment left over after removing well-formed tags is
    # a broken tag (missing bracket, bad strength, spaces in name...).
    leftover = _TAG_RE.sub("", text)
    if _TAG_LIKE_RE.search(leftover):
        raise ValueError(
            "Weekly Prompt LoRA Switch: ラベルのLoRAタグの書き方が"
            f"壊れています: {text!r}。"
            "形は [lora:ファイル名@モデル強度/CLIP強度] です。"
        )
    if not tags:
        return None
    names = [match.group("name") for match in tags]
    if "none" in names:
        if len(tags) == 1:
            return "none"
        raise ValueError(
            "Weekly Prompt LoRA Switch: [lora:none] は単独でのみ"
            f"使えます。他のタグと並べないでください: {text!r}。"
        )

    name_map = name_map or {}
    instructions = []
    for index, match in enumerate(tags):
        try:
            instructions.extend(_resolve_name(
                match.group("name"), match.group("model"),
                match.group("clip"), name_map, (), 0,
            ))
        except ValueError as exc:
            raise ValueError(
                f"{exc} ({index + 1}番目のタグ {match.group(0)!r})"
            ) from exc
    return instructions


def parse_label_lora(label, name_map=None):
    """Stage-1 single-LoRA parse, kept for compatibility.

    Same returns as stage 1: None, "none", or one instruction dict.
    A label resolving to several LoRAs raises, pointing at
    :func:`parse_label_loras`.
    """
    instructions = parse_label_loras(label, name_map)
    if instructions is None or instructions == "none":
        return instructions
    if len(instructions) != 1:
        raise ValueError(
            "Weekly Prompt LoRA Switch: このラベルは"
            f"{len(instructions)}件のLoRAに解決されます: {label!r}。"
            "複数LoRAは parse_label_loras で読んでください。"
        )
    return instructions[0]


def _format_applied(instructions):
    if not instructions:
        return "none"
    return ", ".join(
        f"{ins['file']}@{ins['model']:g}/{ins['clip']:g}"
        for ins in instructions
    )


def _comfy_modules():
    try:
        import comfy.sd
        import comfy.utils
        import folder_paths
    except ImportError as exc:
        raise RuntimeError(
            "Weekly Prompt LoRA Switch: ComfyUIの外ではLoRAを適用"
            "できません (comfy / folder_paths が見つかりません)。"
        ) from exc
    return comfy, folder_paths


def _check_lora_files(instructions, cell_key, label):
    """Resolve every instruction's file before anything is applied.

    Returns the list of full paths. A missing file stops here, so a
    combination is never half-applied (stage-2 spec section 7).
    """
    _, folder_paths = _comfy_modules()
    paths = []
    for index, instruction in enumerate(instructions):
        file_name = instruction["file"]
        full_path = folder_paths.get_full_path("loras", file_name)
        if not full_path:
            raise ValueError(
                "Weekly Prompt LoRA Switch: LoRAファイルが"
                f"見つかりません: セル {cell_key}、ラベル {label!r}、"
                f"{index + 1}番目のLoRA、ファイル {file_name!r}。"
                "models/loras 配下の名前と合っているか確認してください。"
            )
        paths.append(full_path)
    return paths


def _apply_loras(model, clip, instructions, cell_key, label):
    """Apply instructions in written order via the standard path."""
    comfy, _ = _comfy_modules()
    paths = _check_lora_files(instructions, cell_key, label)
    for instruction, full_path in zip(instructions, paths):
        lora = _LORA_CACHE.get(full_path)
        if lora is None:
            lora = comfy.utils.load_torch_file(full_path, safe_load=True)
            _LORA_CACHE[full_path] = lora
        model, clip = comfy.sd.load_lora_for_models(
            model, clip, lora, instruction["model"], instruction["clip"]
        )
    return model, clip


def _apply_lora(model, clip, instruction, cell_key, label):
    """Apply one LoRA through ComfyUI's standard loader path."""
    return _apply_loras(model, clip, [instruction], cell_key, label)


_NAME_MAP_TOOLTIP = (
    'Short-name map as JSON, e.g. '
    '{"my_lora": {"file": "my_lora.safetensors",'
    ' "model": 0.8, "clip": 0.6},'
    ' "style_lora": "style_lora.safetensors",'
    ' "evening_set": [{"name": "style_lora"},'
    ' {"file": "extra.safetensors", "model": 0.5, "clip": 0.5}]}'
)


class WeeklyPromptLoraSwitch:
    """Switch LoRAs on/off from the selected cell's label tags.

    Connect the calendar node's ``calendar_data`` output plus the
    checkpoint's MODEL/CLIP. Several tags stack in written order.
    ``applied`` reports what was actually applied
    ("file@model/clip, ..." in order, or "none") for checking the
    wiring.
    """

    CATEGORY = "prompt"
    FUNCTION = "switch"
    RETURN_TYPES = ("MODEL", "CLIP", "STRING")
    RETURN_NAMES = ("model", "clip", "applied")

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "model": ("MODEL",),
                "clip": ("CLIP",),
                "calendar_data": ("STRING", {"forceInput": True, "multiline": True}),
            },
            "optional": {
                "name_map": (
                    "STRING",
                    {
                        "default": "",
                        "multiline": True,
                        "tooltip": _NAME_MAP_TOOLTIP,
                    },
                ),
            },
        }

    def switch(self, model, clip, calendar_data, name_map=""):
        data = _load(calendar_data)
        cell_key = data.get("selected_key") or "Mon_1"
        label = (data.get(cell_key + "_label") or "").strip()

        try:
            instructions = parse_label_loras(label, _parse_name_map(name_map))
        except ValueError as exc:
            raise ValueError(
                f"{exc} (セル {cell_key}、ラベル {label!r})"
            ) from exc

        if instructions is None or instructions == "none":
            return (model, clip, "none")

        new_model, new_clip = _apply_loras(
            model, clip, instructions, cell_key, label
        )
        return (new_model, new_clip, _format_applied(instructions))


class WeeklyPromptLoraSwitchBatch:
    """Per-cell LoRA switching for List/Batch runs (stage 2).

    Connect the List/Batch node's ``labels`` (and ``cell_keys`` for
    error messages) plus the checkpoint's MODEL/CLIP. Outputs are
    per-cell lists aligned with prompts / seeds / filenames, so the
    downstream sampler runs once per cell with that cell's LoRA
    combination. Every cell is resolved and every file checked
    before the first application: one broken cell stops the whole
    batch with the cell key, label and tag position, instead of
    generating some cells with the wrong combination. The same
    combination appearing in several cells is applied per cell (no
    result reuse yet; correctness first, stage-2 provisional).
    """

    CATEGORY = "prompt"
    FUNCTION = "switch_batch"
    INPUT_IS_LIST = True
    RETURN_TYPES = ("MODEL", "CLIP", "STRING")
    RETURN_NAMES = ("model", "clip", "applied")
    OUTPUT_IS_LIST = (True, True, True)

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "model": ("MODEL",),
                "clip": ("CLIP",),
                "labels": ("STRING", {"forceInput": True}),
            },
            "optional": {
                "cell_keys": ("STRING", {"forceInput": True}),
                "name_map": (
                    "STRING",
                    {
                        "default": "",
                        "multiline": True,
                        "tooltip": _NAME_MAP_TOOLTIP,
                    },
                ),
            },
        }

    def switch_batch(self, model, clip, labels, cell_keys=None,
                     name_map=""):
        # INPUT_IS_LIST: every input arrives as a list. MODEL/CLIP
        # and the name map are single values wrapped in a list;
        # labels / cell_keys are the per-cell lists themselves.
        base_model = model[0] if isinstance(model, list) else model
        base_clip = clip[0] if isinstance(clip, list) else clip
        if isinstance(name_map, list):
            name_map = name_map[0] if name_map else ""
        if isinstance(labels, str):
            labels = [labels]
        labels = list(labels or [])
        if not labels:
            raise ValueError(
                "Weekly Prompt LoRA Switch Batch: labels が空です。"
                "List/Batchノードの labels 出力をつないでください。"
            )
        if isinstance(cell_keys, str):
            cell_keys = [cell_keys]
        cell_keys = list(cell_keys or [])
        if cell_keys and len(cell_keys) != len(labels):
            raise ValueError(
                "Weekly Prompt LoRA Switch Batch: labels "
                f"({len(labels)}件) と cell_keys ({len(cell_keys)}件) "
                "の長さが合いません。"
            )
        keys = cell_keys or [f"#{i + 1}" for i in range(len(labels))]

        parsed_map = _parse_name_map(name_map)
        # Resolve every cell first: one broken cell stops the whole
        # batch before anything is applied.
        per_cell = []
        for key, label in zip(keys, labels):
            label = (label or "").strip()
            try:
                instructions = parse_label_loras(label, parsed_map)
            except ValueError as exc:
                raise ValueError(
                    f"{exc} (セル {key}、ラベル {label!r})"
                ) from exc
            per_cell.append((key, label, instructions))

        # Check every file before applying any of them.
        for key, label, instructions in per_cell:
            if instructions and instructions != "none":
                _check_lora_files(instructions, key, label)

        models, clips, applied_list = [], [], []
        for key, label, instructions in per_cell:
            if instructions is None or instructions == "none":
                models.append(base_model)
                clips.append(base_clip)
                applied_list.append("none")
            else:
                new_model, new_clip = _apply_loras(
                    base_model, base_clip, instructions, key, label
                )
                models.append(new_model)
                clips.append(new_clip)
                applied_list.append(_format_applied(instructions))
        return (models, clips, applied_list)


NODE_CLASS_MAPPINGS = {
    "WeeklyPromptLoraSwitch": WeeklyPromptLoraSwitch,
    "WeeklyPromptLoraSwitchBatch": WeeklyPromptLoraSwitchBatch,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "WeeklyPromptLoraSwitch": "Weekly Prompt LoRA Switch",
    "WeeklyPromptLoraSwitchBatch": "Weekly Prompt LoRA Switch Batch",
}
