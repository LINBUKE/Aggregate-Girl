#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Xiaomi-OCR-0 local HTTP service for 期末急救包.
默认端口 8790，只监听 127.0.0.1。

GET  /health -> {ok, ready, loading, error, device, model}
POST /ocr    -> {ok, text, pages?, elapsed, device, model}
  body: {"imageBase64": "...", "mode": "document|text", "maxTokens": 4096}
  或   {"pdfBase64": "...", "mode": "document|text", "maxTokens": 4096, "maxPages": 30}
"""
import os
import sys
import io
import json
import time
import base64
import tempfile
import threading
import traceback
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_DIR = os.environ.get("XIAOMI_OCR_MODEL", os.path.join(BASE_DIR, "model"))
PORT = int(os.environ.get("XIAOMI_OCR_PORT", "8790"))
MAX_BODY = 200 * 1024 * 1024

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

PROMPT_DOCUMENT = (
    "Extract all information from the main body of the document image and represent it "
    "in markdown format, ignoring headers and footers. Tables should be expressed in "
    "Markdown table format, formulas in the document should be represented using LATEX "
    "format, and the parsing should be organized according to the reading order."
)
PROMPT_TEXT = "Extract the text in the image."

state = {
    "ready": False,
    "loading": True,
    "error": "",
    "device": "",
    "model": MODEL_DIR,
    "loaded_at": 0,
}
_lock = threading.Lock()
_model = None
_processor = None
job = {
    "active": False, "kind": "", "total": 0, "processed": 0,
    "started_at": 0, "page_elapsed": 0, "error": "", "finished_at": 0,
}
_job_lock = threading.Lock()


def log(*args):
    line = time.strftime("%Y-%m-%d %H:%M:%S") + "  " + " ".join(str(a) for a in args)
    try:
        print(line, flush=True)
    except Exception:
        pass
    try:
        with open(os.path.join(BASE_DIR, "server.log"), "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except Exception:
        pass


def load_model():
    global _model, _processor
    t0 = time.time()
    try:
        import torch
        from transformers import AutoModelForImageTextToText, AutoProcessor

        log("加载模型:", MODEL_DIR)
        _processor = AutoProcessor.from_pretrained(MODEL_DIR)
        device = "cuda" if torch.cuda.is_available() else "cpu"
        dtype = torch.float16 if device == "cuda" else torch.float32
        _model = AutoModelForImageTextToText.from_pretrained(MODEL_DIR, dtype=dtype).to(device).eval()
        state["device"] = device
        state["ready"] = True
        state["loading"] = False
        state["loaded_at"] = int(time.time())
        log("模型就绪:", device, "耗时", round(time.time() - t0, 1), "秒")
    except Exception as e:
        state["loading"] = False
        state["error"] = str(e)
        state["ready"] = False
        log("模型加载失败:", e)
        log(traceback.format_exc())


def run_ocr(image_path, prompt, max_tokens):
    import torch

    messages = [{
        "role": "user",
        "content": [
            {"type": "image", "url": image_path},
            {"type": "text", "text": prompt},
        ],
    }]
    with _lock:
        inputs = _processor.apply_chat_template(
            messages, tokenize=True, add_generation_prompt=True,
            return_dict=True, return_tensors="pt",
        ).to(_model.device)
        with torch.inference_mode():
            out = _model.generate(**inputs, max_new_tokens=max_tokens, do_sample=False)
        new_tokens = out[:, inputs["input_ids"].shape[1]:]
        return _processor.batch_decode(new_tokens, skip_special_tokens=True)[0].strip()


def read_body(handler):
    n = int(handler.headers.get("Content-Length") or 0)
    if n <= 0:
        return {}
    if n > MAX_BODY:
        raise ValueError("请求体过大")
    raw = handler.rfile.read(n)
    return json.loads(raw.decode("utf-8"))


class Handler(BaseHTTPRequestHandler):
    server_version = "XiaomiOCR/1.0"

    def _send(self, code, obj):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        if self.path.split("?")[0] == "/health":
            return self._send(200, {"ok": True, **state})
        if self.path.split("?")[0] == "/progress":
            return self._send(200, {"ok": True, **job})
        return self._send(404, {"ok": False, "error": "not found"})

    def do_POST(self):
        if self.path.split("?")[0] != "/ocr":
            return self._send(404, {"ok": False, "error": "not found"})
        if not state["ready"]:
            return self._send(503, {
                "ok": False,
                "error": state["error"] or "模型仍在加载，请稍候",
                "loading": state["loading"],
            })
        with _job_lock:
            if job["active"]:
                return self._send(503, {"ok": False, "error": "已有识别任务在进行，请等待完成"})
            job.update({
                "active": True, "kind": "", "total": 0, "processed": 0,
                "started_at": int(time.time()), "page_elapsed": 0, "error": "", "finished_at": 0,
            })
        t0 = time.time()
        tmpdir = tempfile.mkdtemp(prefix="xiaomi-ocr-")
        try:
            body = read_body(self)
            mode = str(body.get("mode") or "document").lower()
            prompt = PROMPT_TEXT if mode == "text" else PROMPT_DOCUMENT
            max_tokens = int(body.get("maxTokens") or 4096)
            if body.get("imageBase64"):
                job.update({"kind": "image", "total": 1})
                path = os.path.join(tmpdir, "image.png")
                with open(path, "wb") as f:
                    f.write(base64.b64decode(body["imageBase64"]))
                text = run_ocr(path, prompt, max_tokens)
                job["processed"] = 1
                return self._send(200, {
                    "ok": True, "text": text, "elapsed": round(time.time() - t0, 1),
                    "device": state["device"], "model": state["model"],
                })
            if body.get("pdfBase64"):
                import pypdfium2 as pdfium
                from PIL import Image

                pdf_path = os.path.join(tmpdir, "doc.pdf")
                with open(pdf_path, "wb") as f:
                    f.write(base64.b64decode(body["pdfBase64"]))
                pdf = pdfium.PdfDocument(pdf_path)
                total = len(pdf)
                max_pages = int(body.get("maxPages") or 30)
                job.update({"kind": "pdf", "total": min(total, max_pages)})
                pages = []
                for i in range(min(total, max_pages)):
                    t1 = time.time()
                    page = pdf[i]
                    bitmap = page.render(scale=1.7)
                    img = bitmap.to_pil().convert("RGB")
                    img_path = os.path.join(tmpdir, "page-%d.png" % (i + 1))
                    img.save(img_path)
                    text = run_ocr(img_path, prompt, max_tokens)
                    pages.append({"index": i + 1, "text": text, "elapsed": round(time.time() - t1, 1)})
                    job.update({"processed": i + 1, "page_elapsed": pages[-1]["elapsed"]})
                    log("PDF 第", i + 1, "/", min(total, max_pages), "页完成", pages[-1]["elapsed"], "秒")
                return self._send(200, {
                    "ok": True,
                    "text": "\n\n---\n\n".join(p["text"] for p in pages if p["text"]),
                    "pages": pages,
                    "totalPages": total,
                    "processedPages": len(pages),
                    "elapsed": round(time.time() - t0, 1),
                    "device": state["device"],
                    "model": state["model"],
                })
            return self._send(400, {"ok": False, "error": "缺少 imageBase64 或 pdfBase64"})
        except Exception as e:
            job["error"] = str(e)
            log("OCR 失败:", e)
            log(traceback.format_exc())
            return self._send(500, {"ok": False, "error": str(e)})
        finally:
            job["active"] = False
            job["finished_at"] = int(time.time())
            try:
                for name in os.listdir(tmpdir):
                    os.remove(os.path.join(tmpdir, name))
                os.rmdir(tmpdir)
            except Exception:
                pass

    def log_message(self, fmt, *args):
        log("[http]", fmt % args)


def main():
    threading.Thread(target=load_model, daemon=True).start()
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    log("Xiaomi-OCR-0 服务已启动: http://127.0.0.1:%d" % PORT)
    srv.serve_forever()


if __name__ == "__main__":
    main()
