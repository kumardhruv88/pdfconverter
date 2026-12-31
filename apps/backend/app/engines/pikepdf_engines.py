"""pikepdf/qpdf engines (MPL-2.0 / Apache-2.0): permissive, pure-Python-installable.

compress (fallback when Ghostscript is absent), repair, protect, unlock.

`run` is called in the API process and only starts pdf_cli.py; `work` is what happens there, for one file.
"""

from __future__ import annotations

import io
import secrets
import shutil
from pathlib import Path
from typing import Any

from app.engines import isolated
from app.engines.base import EngineError, JobContext

LEVELS = {  # max image side in px, JPEG quality
    "extreme": (1000, 45),
    "recommended": (1600, 68),
    "low": (2400, 85),
}


def _available() -> bool:
    try:
        import pikepdf  # noqa: F401
    except ImportError:
        return False
    return True


def _out(ctx: JobContext, src: Path, suffix: str) -> Path:
    out = ctx.workdir / "out" / f"{src.stem}_{suffix}.pdf"
    out.parent.mkdir(parents=True, exist_ok=True)
    return out


def _open(src: Path, password: str = "") -> Any:
    import pikepdf

    try:
        return pikepdf.open(src, password=password)
    except pikepdf.PasswordError as e:
        raise EngineError("WRONG_PASSWORD" if password else "PDF_ENCRYPTED") from e
    except pikepdf.PdfError as e:
        raise EngineError("PDF_CORRUPT") from e


def _recompress_images(pdf: Any, max_side: int, quality: int) -> int:
    """Re-encode large or bloated images as JPEG. Skips masks, odd colorspaces and anything that grows."""
    import pikepdf
    from PIL import Image

    changed = 0
    seen: set[tuple[int, int]] = set()
    for page in pdf.pages:
        images = page.get_images() if hasattr(page, "get_images") else page.images  # pikepdf >= 10.x
        for _, raw in images.items():
            key = raw.objgen
            if key in seen:
                continue
            seen.add(key)
            try:
                if "/SMask" in raw or "/Mask" in raw or raw.get("/ImageMask", False):
                    continue
                img = pikepdf.PdfImage(raw).as_pil_image()
                if img.mode not in ("RGB", "L"):
                    img = img.convert("RGB")
                if max(img.size) > max_side:
                    img.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                img.save(buf, "JPEG", quality=quality, optimize=True)
                data = buf.getvalue()
                if len(data) >= len(raw.read_raw_bytes()):
                    continue
                raw.write(data, filter=pikepdf.Name.DCTDecode)
                raw.ColorSpace = pikepdf.Name.DeviceGray if img.mode == "L" else pikepdf.Name.DeviceRGB
                raw.BitsPerComponent = 8
                raw.Width, raw.Height = img.size
                if "/DecodeParms" in raw:
                    del raw.DecodeParms
                if "/Decode" in raw:
                    del raw.Decode
                changed += 1
            except Exception:  # noqa: BLE001,S112 - unusual image: leave it untouched
                continue
    return changed


class _Isolated:
    id: str
    stage = ""

    def available(self) -> bool:
        return _available()

    def work(self, ctx: JobContext, src: Path, options: dict[str, Any]) -> list[Path]:
        raise NotImplementedError

    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]:
        outputs: list[Path] = []
        for i, src in enumerate(inputs):
            made = isolated.call(
                "engine",
                cwd=ctx.workdir,
                timeout_s=ctx.timeout_s,
                id=self.id,
                workdir=ctx.workdir.resolve(),
                src=src.resolve(),
                options=options,
            )
            outputs += [Path(p) for p in made]
            ctx.report((i + 1) / len(inputs), self.stage)
        return outputs


class PikepdfCompress(_Isolated):
    id = "pikepdf-compress"
    stage = "compress"
    license = "MPL-2.0"

    def work(self, ctx: JobContext, src: Path, options: dict[str, Any]) -> list[Path]:
        import pikepdf

        max_side, quality = LEVELS.get(options.get("level", "recommended"), LEVELS["recommended"])
        dst = _out(ctx, src, "compressed")
        with _open(src) as pdf:
            _recompress_images(pdf, max_side, quality)
            pdf.remove_unreferenced_resources()
            pdf.save(
                dst,
                compress_streams=True,
                recompress_flate=True,
                object_stream_mode=pikepdf.ObjectStreamMode.generate,
            )
        if dst.stat().st_size >= src.stat().st_size:
            shutil.copyfile(src, dst)  # never return a bigger file
        return [dst]


class PikepdfRepair(_Isolated):
    id = "qpdf-repair"
    license = "Apache-2.0"

    def work(self, ctx: JobContext, src: Path, options: dict[str, Any]) -> list[Path]:
        dst = _out(ctx, src, "repaired")
        with _open(src) as pdf:  # qpdf reconstructs broken xref tables on open
            pdf.save(dst)
        return [dst]


class PikepdfProtect(_Isolated):
    id = "pikepdf-protect"
    license = "MPL-2.0"

    def work(self, ctx: JobContext, src: Path, options: dict[str, Any]) -> list[Path]:
        import pikepdf

        password = options.get("password") or ""
        if not password:
            raise EngineError("VALIDATION_ERROR", "password required")
        edit = bool(options.get("allowEdit", False))
        allow = pikepdf.Permissions(
            print_lowres=bool(options.get("allowPrint", True)),
            print_highres=bool(options.get("allowPrint", True)),
            extract=bool(options.get("allowCopy", False)),
            accessibility=True,
            modify_other=edit,
            modify_annotation=edit,
            modify_assembly=edit,
            modify_form=edit,
        )
        dst = _out(ctx, src, "protected")
        with _open(src) as pdf:
            pdf.save(
                dst, encryption=pikepdf.Encryption(owner=secrets.token_urlsafe(24), user=password, R=6, allow=allow)
            )
        return [dst]


class PikepdfUnlock(_Isolated):
    id = "pikepdf-unlock"
    license = "MPL-2.0"

    def work(self, ctx: JobContext, src: Path, options: dict[str, Any]) -> list[Path]:
        dst = _out(ctx, src, "unlocked")
        with _open(src, options.get("password") or "") as pdf:
            pdf.save(dst)  # saving without `encryption=` writes an unencrypted file
        return [dst]


class PikepdfExtractImages(_Isolated):
    """PDF to JPG, mode "extract": pull embedded images out in their original encoding."""

    id = "pikepdf-extract-images"
    license = "MPL-2.0"

    def work(self, ctx: JobContext, src: Path, options: dict[str, Any]) -> list[Path]:
        import pikepdf

        if options.get("mode", "pages") != "extract":
            raise EngineError("VALIDATION_ERROR", "page rendering runs in the browser")
        outdir = ctx.workdir / "out"
        outdir.mkdir(parents=True, exist_ok=True)
        outputs: list[Path] = []
        seen: set[tuple[int, int]] = set()
        with _open(src) as pdf:
            for pno, page in enumerate(pdf.pages, start=1):
                images = page.get_images() if hasattr(page, "get_images") else page.images
                for k, (_, raw) in enumerate(images.items(), start=1):
                    if raw.objgen in seen:
                        continue
                    seen.add(raw.objgen)
                    try:
                        written = pikepdf.PdfImage(raw).extract_to(
                            fileprefix=str(outdir / f"{src.stem}_p{pno:03d}_{k}")
                        )
                    except Exception:  # noqa: BLE001,S112 - exotic encodings are skipped
                        continue
                    outputs.append(Path(written))
                    if len(outputs) >= 500:
                        return outputs
        if not outputs:
            raise EngineError("NO_IMAGES", "no embedded images found")
        return outputs


ENGINES: dict[str, _Isolated] = {
    e.id: e for e in (PikepdfCompress(), PikepdfRepair(), PikepdfProtect(), PikepdfUnlock(), PikepdfExtractImages())
}
