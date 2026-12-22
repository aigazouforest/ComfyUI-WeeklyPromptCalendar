# Weekly Prompt Calendar

ラベルの最後に `[lora:名前]` と書くと、そのセルの生成だけそのLoRAが効きます。並べて書くと書いた順に重なります。

Write `[lora:name]` at the end of a label, and that LoRA applies only to that cell. Write several tags to stack LoRAs in order.

## 何ができるか / What it does

- 曜日×10枠のカレンダーに、セルごとのプロンプトとラベルを書けます。
- 単発生成では、選択したセルのラベルでLoRAを切り替えます。
- 一括生成では、セルごとにLoRAを切り替えながらList / Batchで展開できます。
- LoRAファイルは同梱しません。自分のLoRAへ差し替えて使ってください。

## インストール / Installation

1. ComfyUI-Manager / Comfy Registry: 公開後に `Weekly Prompt Calendar` で検索してください。
2. 手動: このフォルダをComfyUIの `custom_nodes/` へ置き、ComfyUIを再起動してください。
3. git clone: `ComfyUI-WeeklyPromptCalendar` リポジトリを `custom_nodes/` へ clone し、ComfyUIを再起動してください。

追加依存はありません。Python標準機能とComfyUI標準経路だけを使います。対応ComfyUIバージョンは公開前検めで実物確認してから明記します。

## 使い方 / Usage

1. `Weekly Prompt Calendar` で曜日×枠にプロンプトとラベルを書きます。
2. ラベル末尾にタグを書きます。
   - 明示形: `morning [lora:my_lora.safetensors@0.8/0.6]`
   - 名前形: `morning [lora:my_lora]`
   - 重ねがけ: `evening [lora:style_lora] [lora:extra.safetensors@0.5/0.5]`
   - 明示オフ: `garden [lora:none]` (`[lora:none]` は単独でのみ有効)
3. 単発は `Weekly Prompt LoRA Switch` へ、カレンダーの `calendar_data` とMODEL / CLIPをつなぎます。
4. 一括は `Weekly Prompt List` または `Weekly Prompt Batch` と `Weekly Prompt LoRA Switch Batch` をつなぎます。

強度は `@モデル強度/CLIP強度` で書きます。1つだけ書くと両方に効きます。省略した場合は対応表の値、次に既定1.0 / 1.0を使います。見つからないLoRAや壊れたタグは、セルキーとラベル付きで止まります。

### 対応表 (name_map) の例 / Name map example

```json
{
  "my_lora": {"file": "my_lora.safetensors", "model": 0.8, "clip": 0.6},
  "style_lora": "style_lora.safetensors",
  "evening_set": [
    {"name": "style_lora"},
    {"file": "extra.safetensors", "model": 0.5, "clip": 0.5}
  ]
}
```

作例は `examples/` にあります。作例のLoRA名は汎用例です。

## ノード一覧 / Nodes

| ノード | 役割 |
|---|---|
| Weekly Prompt Calendar | 曜日×10枠、セルごとのプロンプトとラベル、`prompt` と `calendar_data` を出す |
| Weekly Prompt List | 一括展開、`prompts` / `filenames` / `count` |
| Weekly Prompt Batch | 一括生成、`prompts` / `filenames` / `seeds` / `count` |
| Weekly Prompt LoRA Switch | ラベルでLoRA単体・複数のオンオフと強度、名前対応表 |
| Weekly Prompt LoRA Switch Batch | 複数LoRA重ねがけ、一括生成セルごと切り替え |

## ライセンスとサポート / License and support

ライセンスはMITです。ライセンスはコードに付くもので、登録済みセットやプロンプト集などのデータはこの公開物に含まれません。

問い合わせはGitHub Issuesを正とします。サポートは、インストールできない、ノードが表示されない、タグ解釈が仕様と違うといった不具合報告までです。個別のワークフロー構築、LoRAの作り方、生成結果の品質相談は範囲外です。対応はベストエフォートで、約束はしません。個人情報を含む報告は受け付けません。

キャラクター登録ノードと登録済みセットはこの公開物に含まれません。メンバーシップで提供する形を予定しています。

変更履歴は [CHANGELOG.md](CHANGELOG.md) を見てください。
