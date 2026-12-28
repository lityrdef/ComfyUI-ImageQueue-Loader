"""Dependency-free packaging checks runnable on any Python 3.10+ CI runner."""

from __future__ import annotations

import ast
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_required_files_exist():
    for relative in ("__init__.py", "node.py", "web/image_queue_loader.js", "README.md", "LICENSE", "pyproject.toml"):
        path = ROOT / relative
        assert path.is_file() and path.stat().st_size > 100, relative


def test_backend_exposes_four_v3_nodes_and_entrypoint():
    init_tree = ast.parse((ROOT / "__init__.py").read_text(encoding="utf-8"))
    names = {node.id for node in ast.walk(init_tree) if isinstance(node, ast.Name)}
    names |= {node.name for node in ast.walk(init_tree) if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))}
    for name in ("ImageQueueLoader", "ImageQueueLoaderSelect", "ImageQueueLoaderOrder", "ImageQueueLoaderStudio"):
        assert name in names
    assert "comfy_entrypoint" in names and "WEB_DIRECTORY" in names

    tree = ast.parse((ROOT / "node.py").read_text(encoding="utf-8"))
    classes = [node.name for node in tree.body if isinstance(node, ast.ClassDef)]
    assert classes == ["ImageQueueLoader", "ImageQueueLoaderSelect", "ImageQueueLoaderOrder", "ImageQueueLoaderStudio"]
    ids = []
    displays = []
    for node in tree.body:
        if not isinstance(node, ast.ClassDef):
            continue
        for inner in ast.walk(node):
            if isinstance(inner, ast.Return) and isinstance(inner.value, ast.Call) and getattr(inner.value.func, "id", "") == "_loader_schema":
                ids.append(inner.value.args[0].value)
                displays.append(inner.value.args[1].value)
    # Stable workflow/API ids plus professional public names.
    assert ids == [
        "AdvancedMultiImageLoader", "AdvancedMultiImageLoaderPlus",
        "AdvancedMultiImageLoaderUltra", "AdvancedMultiImageLoaderMax",
    ]
    assert displays == [
        "Image Queue Loader", "Image Queue Loader · Select",
        "Image Queue Loader · Order", "Image Queue Loader · Studio",
    ]


def test_frontend_contains_professional_guidance_and_has_no_machine_paths():
    source = (ROOT / "web/image_queue_loader.js").read_text(encoding="utf-8")
    assert 'name: "ComfyUI.ImageQueueLoader"' in source
    for text in ("选择或拖入图片", "Ctrl 点选", "拖动缩略图排序", "悬停缩略图 2 秒"):
        assert text in source
    for forbidden in ("node_modules", "http://", "https://", "webhook"):
        assert forbidden not in source


def test_release_versions_are_consistent():
    project = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["project"]
    package = __import__("json").loads((ROOT / "package.json").read_text(encoding="utf-8"))
    init_source = (ROOT / "__init__.py").read_text(encoding="utf-8")
    version = project["version"]
    assert version == package["version"] == "1.1.0"
    assert f'__version__ = "{version}"' in init_source
    assert project["urls"]["Repository"] == "https://github.com/lityrdef/ComfyUI-ImageQueue-Loader"


if __name__ == "__main__":
    # Also runnable without pytest.
    for name, value in sorted(globals().copy().items()):
        if name.startswith("test_") and callable(value):
            value()
            print("PASS", name)
