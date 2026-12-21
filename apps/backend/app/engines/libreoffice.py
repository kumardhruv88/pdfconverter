"""Office → PDF with LibreOffice headless (MPL-2.0). One isolated profile per job.

unoserver (warm process) replaces per-job soffice once we run dedicated workers.
"""

from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any

from app.engines.base import EngineError, JobContext, run_engine

# Documents can link to pictures and data elsewhere. LibreOffice would fetch those by itself, also from the
# private network of the server, so it may neither follow links nor reach a proxy, and macros never run.
_PROFILE = """<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema"
 xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
{items}
</oor:items>
"""
_SECURITY = "/org.openoffice.Office.Common/Security/Scripting"
_INET = "/org.openoffice.Inet/Settings"
_SETTINGS = [
    (_SECURITY, "BlockUntrustedRefererLinks", "true"),
    (_SECURITY, "DisableActiveContent", "true"),
    (_SECURITY, "DisableMacrosExecution", "true"),
    (_SECURITY, "MacroSecurityLevel", "3"),
    (_INET, "ooInetProxyType", "2"),
    (_INET, "ooInetHTTPProxyName", "127.0.0.1"),
    (_INET, "ooInetHTTPProxyPort", "9"),
    (_INET, "ooInetHTTPSProxyName", "127.0.0.1"),
    (_INET, "ooInetHTTPSProxyPort", "9"),
]


# every sheet on one page, scaled to fit
FIT_TO_PAGE = '{"SinglePageSheets":{"type":"boolean","value":"true"}}'


def locked_profile(profile: Path) -> Path:
    items = "\n".join(
        f'<item oor:path="{path}"><prop oor:name="{name}" oor:op="fuse"><value>{value}</value></prop></item>'
        for path, name, value in _SETTINGS
    )
    file = profile / "user" / "registrymodifications.xcu"
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(_PROFILE.format(items=items), encoding="utf-8")
    return profile


class LibreOfficeConvert:
    id = "libreoffice-convert"
    license = "MPL-2.0"

    def binary(self) -> str | None:
        return shutil.which("soffice") or shutil.which("libreoffice")

    def available(self) -> bool:
        return self.binary() is not None

    def command(self, src: Path, outdir: Path, profile: Path, target: str = "pdf") -> list[str]:
        return [
            self.binary() or "soffice",
            f"-env:UserInstallation={profile.resolve().as_uri()}",
            "--headless",
            "--norestore",
            "--nolockcheck",
            "--nodefault",
            "--nologo",
            "--convert-to",
            target,
            "--outdir",
            str(outdir),
            str(src),
        ]

    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]:
        outdir = ctx.workdir / "out"
        outdir.mkdir(parents=True, exist_ok=True)
        outputs = []
        profile = locked_profile(ctx.workdir / "lo-profile")
        fit = options.get("fitToPage")
        target = f"pdf:calc_pdf_Export:{FIT_TO_PAGE}" if fit else "pdf"
        for i, src in enumerate(inputs):
            run_engine(
                self.command(src, outdir, profile, target),
                cwd=ctx.workdir,
                timeout_s=ctx.timeout_s,
                mem_mb=1536,
            )
            produced = outdir / f"{src.stem}.pdf"
            if not produced.exists():
                raise EngineError("ENGINE_FAILED", "LibreOffice produced no output")
            outputs.append(produced)
            ctx.report((i + 1) / len(inputs), "convert")
        return outputs
