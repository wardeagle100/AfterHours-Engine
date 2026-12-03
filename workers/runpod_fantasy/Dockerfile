# Custom Fantasy Director — RunPod Serverless worker
# CPU-build safe: no model downloads / GPU ops during `docker build`.
# FLUX / Wan / Qwen3-TTS weights + Elena LoRA load at runtime from /runpod-volume.

FROM runpod/pytorch:2.4.0-py3.11-cuda12.4.1-devel-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    RUNPOD_VOLUME_PATH=/runpod-volume \
    HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1

# ffmpeg for AAC stems + fMP4 HLS (init.mp4); sox for qwen-tts 25Hz tokenizer path
RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg \
      libsndfile1 \
      sox \
      libsox-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Build from repo root: docker build -f workers/runpod_fantasy/Dockerfile .
COPY workers/runpod_fantasy/requirements.txt /app/requirements.txt
# Install CPU-friendly Python deps only — torch already in base image.
# Do NOT prefetch HuggingFace / Civitai weights here.
# qwen-tts is a pure-Python wheel; --no-deps keeps pip from pulling a newer
# torch/CUDA stack or the Gradio demo extras (not needed for serverless).
RUN pip install --no-cache-dir -r /app/requirements.txt \
 && pip install --no-cache-dir --no-deps "qwen-tts==0.1.1"

COPY workers/runpod_fantasy/handler.py /app/handler.py

# Models expected on network volume (mounted at runtime):
#   /runpod-volume/models/FLUX.1-schnell
#   /runpod-volume/models/Qwen3-TTS-12Hz-1.7B-Base
#   /runpod-volume/loras/elena_ah_v1.safetensors
#   /runpod-volume/voices/elena_master_ref.wav

CMD ["python", "-u", "/app/handler.py"]
