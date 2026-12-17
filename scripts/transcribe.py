"""Local only. The audio argument is raw 16 kHz mono, never an external URL."""
import json, os, sys, hashlib
import numpy as np

# Silence is common in diagram-only lessons. Do this before importing PyTorch
# or loading a model, retaining the same amplitude cutoff as the speech path.
x = np.fromfile(sys.argv[1], dtype="<i2").astype("float32") / 32768.0
if len(x) < 400 or np.max(np.abs(x)) < .002:
    print("[]")
    sys.exit(0)

import torch
import whisper

torch.set_num_threads(4)
name = sys.argv[2]
assert name in ("base.en", "small.en", "base", "small", "tiny.en")
path = os.path.expanduser("~/.cache/whisper/" + name + ".pt")
with open(path, "rb") as f:
    assert hashlib.file_digest(f, "sha256").hexdigest() == whisper._MODELS[name].split("/")[-2]
model = whisper.load_model(path, device="cpu")
result = model.transcribe(x, language="en" if name.endswith(".en") else None, fp16=False,
                          temperature=0, condition_on_previous_text=False, verbose=None)
print(json.dumps([[round(s["start"], 2), round(s["end"], 2), s["text"].strip()]
                 for s in result["segments"] if s["no_speech_prob"] < .78 and s["text"].strip()]))
