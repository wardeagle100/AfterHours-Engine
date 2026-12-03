import hashlib
import os
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Dict, List

import requests
import runpod
import soundfile as sf
import torch
from diffusers import FluxPipeline

VOLUME = Path(os.getenv("RUNPOD_VOLUME_PATH", "/runpod-volume"))
BUNNY_HOST = os.environ["BUNNY_STORAGE_HOST"]
BUNNY_ZONE = os.environ["BUNNY_STORAGE_ZONE"]
BUNNY_PASS = os.environ["BUNNY_STORAGE_PASSWORD"]
BUNNY_CDN_HOST = os.environ["BUNNY_CDN_PULL_HOST"]

ELENA_REF_WAV = str(VOLUME / "voices/elena_master_ref.wav")
ELENA_REF_TEXT = (
    "I was starting to think you wouldn't show up tonight. Take a seat right here "
    "next to me, let the rain pass outside, and tell me what's really on your mind."
)

# Lazy globals kept warm across serverless invocations
_flux_pipe = None
_tts_model = None
_tts_prompt = None
_Qwen3TTSModel = None


def _load_qwen3_tts_model_cls():
    """Defer qwen_tts import so missing install yields a clear runtime error."""
    global _Qwen3TTSModel
    if _Qwen3TTSModel is not None:
        return _Qwen3TTSModel
    try:
        from qwen_tts import Qwen3TTSModel as _Cls
    except ImportError as exc:
        raise RuntimeError(
            "qwen_tts is not installed in this image. The Dockerfile must "
            "`pip install --no-deps qwen-tts==0.1.1` after the pinned CPU deps in "
            "requirements.txt. TTS weights still load from "
            f"{VOLUME / 'models/Qwen3-TTS-12Hz-1.7B-Base'} at runtime."
        ) from exc
    _Qwen3TTSModel = _Cls
    return _Qwen3TTSModel


def bunny_put(local_path: Path, remote_path: str, content_type: str) -> str:
    clean = remote_path.lstrip("/")
    payload = local_path.read_bytes()
    sha256_hex = hashlib.sha256(payload).hexdigest().upper()
    resp = requests.put(
        f"https://{BUNNY_HOST}/{BUNNY_ZONE}/{clean}",
        data=payload,
        headers={
            "AccessKey": BUNNY_PASS,
            "Content-Type": content_type,
            "Checksum": sha256_hex,
        },
        timeout=60,
    )
    resp.raise_for_status()
    return "/" + clean


def get_flux() -> FluxPipeline:
    global _flux_pipe
    if _flux_pipe is None:
        _flux_pipe = FluxPipeline.from_pretrained(
            str(VOLUME / "models/FLUX.1-schnell"),
            torch_dtype=torch.bfloat16,
            local_files_only=True,
        ).to("cuda")
        _flux_pipe.load_lora_weights(str(VOLUME / "loras/elena_ah_v1.safetensors"))
    return _flux_pipe


def get_tts():
    global _tts_model, _tts_prompt
    if _tts_model is None:
        Qwen3TTSModel = _load_qwen3_tts_model_cls()
        _tts_model = Qwen3TTSModel.from_pretrained(
            str(VOLUME / "models/Qwen3-TTS-12Hz-1.7B-Base"),
            device_map="cuda:0",
            dtype=torch.bfloat16,
            local_files_only=True,
        )
        _tts_prompt = _tts_model.create_voice_clone_prompt(
            ref_audio=ELENA_REF_WAV,
            ref_text=ELENA_REF_TEXT,
            x_vector_only_mode=False,
        )
    return _tts_model, _tts_prompt


def render_aac_stem(text: str, out_m4a: Path) -> None:
    tts, prompt = get_tts()
    wavs, sr = tts.generate_voice_clone(text=text, language="English", voice_clone_prompt=prompt)
    tmp_wav = out_m4a.with_suffix(".wav")
    sf.write(str(tmp_wav), wavs[0], sr, subtype="PCM_16")
    subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp_wav),
            "-ac", "1", "-ar", "48000", "-c:a", "aac", "-b:a", "96k", str(out_m4a),
        ],
        check=True,
    )
    tmp_wav.unlink(missing_ok=True)


def package_mp4_to_hls(mp4_path: Path, hls_dir: Path) -> None:
    """fMP4 HLS with explicit init.mp4 (required by EpisodePlayer / Bunny path tokens)."""
    hls_dir.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error", "-i", str(mp4_path),
            "-an", "-c:v", "libx264", "-profile:v", "main", "-crf", "20",
            "-sc_threshold", "0", "-g", "48", "-keyint_min", "48",
            "-hls_time", "2", "-hls_playlist_type", "vod",
            "-hls_segment_type", "fmp4",
            "-hls_fmp4_init_filename", "init.mp4",
            "-hls_segment_filename", str(hls_dir / "seg_%03d.m4s"),
            str(hls_dir / "playlist.m3u8"),
        ],
        check=True,
    )


def animate_keyframe_wan22(image_url: str, motion_prompt: str, out_mp4: Path) -> None:
    """Calls RunPod Wan 2.2 I2V 720p endpoint (or swap for local ComfyUI Wan 2.2 workflow)."""
    wan_endpoint = os.environ["RUNPOD_WAN22_I2V_ENDPOINT_ID"]
    wan_key = os.environ["RUNPOD_API_KEY"]
    resp = requests.post(
        f"https://api.runpod.ai/v2/{wan_endpoint}/runsync",
        headers={"Authorization": f"Bearer {wan_key}", "Content-Type": "application/json"},
        json={"input": {"image": image_url, "prompt": motion_prompt, "duration": 5}},
        timeout=240,
    )
    resp.raise_for_status()
    video_url = resp.json()["output"]["video_url"]
    vid_bytes = requests.get(video_url, timeout=60).content
    out_mp4.write_bytes(vid_bytes)


def handle_voice_note(inp: Dict[str, Any], tmp_dir: Path) -> Dict[str, Any]:
    """Intertwined Roleplay voice_note — AAC stem to Bunny; webhook HMAC owned by app."""
    message_id = inp["message_id"]
    session_id = inp["session_id"]
    text = inp["text"]
    base_prefix = f"/private/{session_id}/voice/{message_id}"
    out_m4a = tmp_dir / "voice_note.m4a"
    render_aac_stem(text, out_m4a)
    cdn_path = bunny_put(out_m4a, f"{base_prefix}/voice_note.m4a", "audio/mp4")
    return {
        "mode": "voice_note",
        "message_id": message_id,
        "job_id": inp.get("job_id", message_id),
        "voice_note_cdn_path": cdn_path,
        "cdn_host": BUNNY_CDN_HOST,
    }


def handler(event: Dict[str, Any]) -> Dict[str, Any]:
    inp = event["input"]
    mode = inp["mode"]  # "storyboard" | "animate" | "voice_note"

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)

        if mode == "voice_note":
            return handle_voice_note(inp, tmp_dir)

        base_prefix = f"/private/{inp['session_id']}/{inp['job_id']}"

        if mode == "storyboard":
            pipe = get_flux()
            keyframes: List[Dict[str, Any]] = []
            for scene in inp["scenes"]:
                idx = scene["scene_index"]
                img = pipe(
                    prompt=scene["flux_image_prompt"],
                    guidance_scale=0.0,
                    num_inference_steps=4,
                    width=768,
                    height=1344,
                ).images[0]
                jpg_path = tmp_dir / f"s{idx}_keyframe.jpg"
                img.save(str(jpg_path), quality=92)
                cdn_img = bunny_put(jpg_path, f"{base_prefix}/s{idx}_keyframe.jpg", "image/jpeg")
                keyframes.append({"scene_index": idx, "keyframe_cdn_path": cdn_img})

            # Render instant voice tease for Scene 1 using the member's phonetic name spelling
            s1 = inp["scenes"][0]
            tease_m4a = tmp_dir / "s1_tease.m4a"
            full_line = f"{s1['dialogue_prefix']} {inp['tts_spelling']}. {s1['dialogue_suffix']}"
            render_aac_stem(full_line, tease_m4a)
            tease_cdn = bunny_put(tease_m4a, f"{base_prefix}/s1_tease.m4a", "audio/mp4")

            return {
                "mode": "storyboard",
                "job_id": inp["job_id"],
                "keyframes": keyframes,
                "preview_voice_cdn_path": tease_cdn,
            }

        if mode == "animate":
            rendered_scenes: List[Dict[str, Any]] = []
            for scene in inp["scenes"]:
                idx = scene["scene_index"]
                mp4_file = tmp_dir / f"s{idx}.mp4"
                animate_keyframe_wan22(scene["signed_keyframe_url"], scene["wan_motion_prompt"], mp4_file)

                hls_local = tmp_dir / f"hls_s{idx}"
                package_mp4_to_hls(mp4_file, hls_local)
                hls_remote_dir = f"{base_prefix}/hls_s{idx}/"
                for f in hls_local.iterdir():
                    if f.name == "init.mp4":
                        ctype = "video/mp4"
                    elif f.suffix == ".m3u8":
                        ctype = "application/vnd.apple.mpegurl"
                    else:
                        ctype = "video/iso.segment"
                    bunny_put(f, f"{hls_remote_dir}{f.name}", ctype)

                pref_m4a = tmp_dir / f"s{idx}_prefix.m4a"
                name_m4a = tmp_dir / f"s{idx}_name.m4a"
                suff_m4a = tmp_dir / f"s{idx}_suffix.m4a"
                render_aac_stem(scene["dialogue_prefix"], pref_m4a)
                render_aac_stem(inp["tts_spelling"], name_m4a)
                render_aac_stem(scene["dialogue_suffix"], suff_m4a)

                rendered_scenes.append({
                    "scene_index": idx,
                    "hls_directory_path": hls_remote_dir,
                    "prefix_stem_path": bunny_put(pref_m4a, f"{base_prefix}/s{idx}_prefix.m4a", "audio/mp4"),
                    "name_stem_path": bunny_put(name_m4a, f"{base_prefix}/s{idx}_name.m4a", "audio/mp4"),
                    "suffix_stem_path": bunny_put(suff_m4a, f"{base_prefix}/s{idx}_suffix.m4a", "audio/mp4"),
                })

            return {"mode": "animate", "job_id": inp["job_id"], "scenes": rendered_scenes}

    raise ValueError(f"Unsupported mode: {mode}")


runpod.serverless.start({"handler": handler})
