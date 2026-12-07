#!/usr/bin/env bash
# AIToolbox 模型自托管拉取脚本：下载 q8 档 ONNX 模型到 <repo>/models-store/（仓库根目录，已 gitignore）。
# AI 工具当前在公开站点隐藏（src/features.js 的 AI_ENABLED = false），模型不参与构建、不进 dist/。
# 启用 AI 时：先把 models-store 恢复为 public/models 再构建，例如
#   cp -al models-store public/models   # 硬链接复制，不占额外磁盘
# 然后 src/features.js 里设 AI_ENABLED = true，npm run build（模型会被打进 dist/models/）。
# 用法: bash scripts/fetch-models.sh  [MODEL_ID ...]   # 不带参数=全部；已存在且大小一致的文件跳过
set -uo pipefail
SRC="${MODEL_SRC:-https://hf-mirror.com}"
DEST="$(cd "$(dirname "$0")/.." && pwd)/models-store"

declare -A FILES
common_mt="config.json generation_config.json tokenizer.json tokenizer_config.json vocab.json special_tokens_map.json quantize_config.json source.spm target.spm"
common_whisper="config.json generation_config.json tokenizer.json tokenizer_config.json vocab.json merges.txt normalizer.json added_tokens.json special_tokens_map.json preprocessor_config.json quantize_config.json"

FILES["Xenova/opus-mt-en-zh"]="$common_mt onnx/encoder_model_quantized.onnx onnx/decoder_model_merged_quantized.onnx"
FILES["Xenova/opus-mt-zh-en"]="$common_mt onnx/encoder_model_quantized.onnx onnx/decoder_model_merged_quantized.onnx"
FILES["Xenova/whisper-base"]="$common_whisper onnx/encoder_model_quantized.onnx onnx/decoder_model_merged_quantized.onnx"
FILES["Xenova/trocr-base-printed"]="config.json generation_config.json tokenizer.json tokenizer_config.json vocab.json merges.txt special_tokens_map.json preprocessor_config.json quantize_config.json onnx/encoder_model_quantized.onnx onnx/decoder_model_merged_quantized.onnx"
FILES["onnx-community/ISNet-ONNX"]="config.json preprocessor_config.json onnx/model_quantized.onnx"
FILES["onnx-community/Qwen2.5-0.5B-Instruct"]="config.json generation_config.json tokenizer.json tokenizer_config.json vocab.json merges.txt added_tokens.json special_tokens_map.json quantize_config.json onnx/model_quantized.onnx"

targets=("$@"); [ ${#targets[@]} -eq 0 ] && targets=("${!FILES[@]}")

fail=0
for m in "${targets[@]}"; do
  for f in ${FILES[$m]}; do
    url="$SRC/$m/resolve/main/$f"
    out="$DEST/$m/$f"
    mkdir -p "$(dirname "$out")"
    if [ -s "$out" ] && [ "$(curl -sI -m 15 "$url" | awk 'BEGIN{IGNORECASE=1}/^content-length:/{print $2}' | tail -1)" = "$(stat -c%s "$out")" ]; then
      echo "skip  $m/$f"; continue
    fi
    echo "fetch $m/$f"
    curl -fSL --retry 3 -m 1800 -o "$out" "$url" || { echo "FAIL  $m/$f"; fail=1; }
    # ONNX magic 校验（不是 HTML 错误页）
    if [[ "$f" == *.onnx ]]; then
      head -c 3 "$out" | grep -q $'\x08' || { echo "BADONNX $m/$f"; fail=1; }
    fi
  done
done
du -sh "$DEST"
exit $fail
