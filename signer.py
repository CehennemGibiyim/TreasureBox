# signer.py
# Node scanner'ının çağırdığı tek Python parçası: imzalama ("şifreleme").
# SignerPy ile x-argus / x-ladon / x-gorgon / x-khronos üretir.
# Protokol: stdin'den satır satır JSON istek, stdout'a satır satır JSON yanıt.
#   istek : {"id": <n>, "params": {...}, "version": 8404}
#   yanıt : {"id": <n>, "ok": true, "data": {x-argus,...}}  |  {"id": <n>, "ok": false, "error": "..."}

import sys
import json

from SignerPy import sign


def log(msg):
    print(f"[signer] {msg}", file=sys.stderr, flush=True)


def do_sign(params, version=8404):
    sig = sign(params=params, payload=None, version=version)
    return {
        "x-argus":   sig["x-argus"],
        "x-ladon":   sig["x-ladon"],
        "x-gorgon":  sig["x-gorgon"],
        "x-khronos": sig["x-khronos"],
    }


def main():
    log("hazır")
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception as e:
            log(f"gecersiz JSON: {e}")
            continue

        rid = req.get("id")
        try:
            data = do_sign(req.get("params", {}), version=req.get("version", 8404))
            out = {"id": rid, "ok": True, "data": data}
        except Exception as e:
            out = {"id": rid, "ok": False, "error": str(e)}

        sys.stdout.write(json.dumps(out, ensure_ascii=False) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
