"""ComfyUI backend for the Image Queue Loader suite.

Each node loads exactly one image per prompt and exposes the same IMAGE/MASK
contract as ComfyUI's native Load Image node. The bundled frontend owns the
queue, selection, ordering, and presentation; the backend stays deliberately
small and workflow-agnostic.

Node type identifiers are kept stable across the professional rename so that
existing workflows and API clients continue to load without migration.
"""

import hashlib
import os

import folder_paths
from comfy_api.latest import io
from nodes import LoadImage


def _input_images():
    input_dir = folder_paths.get_input_directory()
    files = [f for f in os.listdir(input_dir) if os.path.isfile(os.path.join(input_dir, f))]
    return sorted(folder_paths.filter_files_content_types(files, ["image"]))


def _loader_schema(node_id, display_name, description, aliases):
    return io.Schema(
        node_id=node_id,
        display_name=display_name,
        category="image/loaders",
        description=description,
        search_aliases=aliases,
        inputs=[
            io.Combo.Input(
                "image",
                options=_input_images(),
                tooltip="当前帧的图片文件；由 Image Queue Loader 前端自动切换。",
            ),
            io.String.Input(
                "run_token",
                default="",
                optional=True,
                advanced=True,
                tooltip="内部缓存分隔令牌：批量队列与重复轮次由前端自动填写，确保每次提交真实执行；普通 API 调用留空即可。",
            ),
        ],
        outputs=[
            io.Image.Output("images", display_name="IMAGE"),
            io.Mask.Output("mask", display_name="MASK"),
        ],
    )


def _execute(image, run_token=""):
    images, masks = LoadImage().load_image(image)
    return io.NodeOutput(images, masks)


def _validate(image=None, run_token=None, **kwargs):
    if not isinstance(image, str) or not image:
        return "请先在 Image Queue Loader 节点中选择图片。"
    return LoadImage.VALIDATE_INPUTS(image)


def _fingerprint(image=None, run_token=None, **kwargs):
    if not isinstance(image, str) or not image:
        return ""
    path = folder_paths.get_annotated_filepath(image)
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    value = digest.hexdigest()
    if isinstance(run_token, str) and run_token:
        value = hashlib.sha256(f"{value}:{run_token}".encode("utf-8")).hexdigest()
    return value


class ImageQueueLoader(io.ComfyNode):
    """Core: drag/drop a list, then run one complete workflow per image."""

    @classmethod
    def define_schema(cls):
        return _loader_schema(
            "AdvancedMultiImageLoader",  # stable node type id
            "Image Queue Loader",
            "Serial multi-image loader. Choose or drop images, connect IMAGE to any workflow, then Run once. Each image finishes its entire downstream workflow before the next is submitted.",
            [
                "image queue loader", "advanced multi image loader", "serial image loader",
                "图像队列加载器", "高级多图加载器", "高级图片加载", "多图顺序加载",
            ],
        )

    @classmethod
    def execute(cls, image, run_token=""):
        return _execute(image, run_token)

    @classmethod
    def validate_inputs(cls, image=None, run_token=None, **kwargs):
        return _validate(image, run_token, **kwargs)

    @classmethod
    def fingerprint_inputs(cls, image=None, run_token=None, **kwargs):
        return _fingerprint(image, run_token, **kwargs)


class ImageQueueLoaderSelect(io.ComfyNode):
    """Select: Explorer-style multi-selection and bulk queue cleanup."""

    @classmethod
    def define_schema(cls):
        return _loader_schema(
            "AdvancedMultiImageLoaderPlus",  # stable node type id
            "Image Queue Loader · Select",
            "Image Queue Loader Select: Explorer-style click / Ctrl-click / Shift-click / Ctrl+A selection, bulk delete, clear all, and selected-only serial execution.",
            [
                "image queue loader select", "advanced multi image loader plus",
                "图像队列加载器 选择版", "高级多图加载器 plus", "多图选择加载",
            ],
        )

    @classmethod
    def execute(cls, image, run_token=""):
        return _execute(image, run_token)

    @classmethod
    def validate_inputs(cls, image=None, run_token=None, **kwargs):
        return _validate(image, run_token, **kwargs)

    @classmethod
    def fingerprint_inputs(cls, image=None, run_token=None, **kwargs):
        return _fingerprint(image, run_token, **kwargs)


class ImageQueueLoaderOrder(io.ComfyNode):
    """Order: drag sorting, execution strategies, and live queue progress."""

    @classmethod
    def define_schema(cls):
        return _loader_schema(
            "AdvancedMultiImageLoaderUltra",  # stable node type id
            "Image Queue Loader · Order",
            "Image Queue Loader Order: every Select feature plus drag-to-reorder, move selected earlier/later, five execution orders (forward, reverse, filename A-Z, Z-A, random), and live progress.",
            [
                "image queue loader order", "advanced multi image loader ultra",
                "图像队列加载器 排序版", "高级多图加载器 ultra", "多图排序加载", "多图随机顺序加载",
            ],
        )

    @classmethod
    def execute(cls, image, run_token=""):
        return _execute(image, run_token)

    @classmethod
    def validate_inputs(cls, image=None, run_token=None, **kwargs):
        return _validate(image, run_token, **kwargs)

    @classmethod
    def fingerprint_inputs(cls, image=None, run_token=None, **kwargs):
        return _fingerprint(image, run_token, **kwargs)


class ImageQueueLoaderStudio(io.ComfyNode):
    """Studio: Order plus dwell preview, repeat rounds, and stop-after-current."""

    @classmethod
    def define_schema(cls):
        return _loader_schema(
            "AdvancedMultiImageLoaderMax",  # stable node type id
            "Image Queue Loader · Studio",
            "Image Queue Loader Studio: every Order feature plus a 2-second hover preview, 1-99 repeat rounds per selected image with true cache-busting execution, and cooperative stop-after-current.",
            [
                "image queue loader studio", "advanced multi image loader max",
                "图像队列加载器 旗舰版", "图像队列工作室", "高级多图加载器 max", "多图悬停预览", "多图重复执行",
            ],
        )

    @classmethod
    def execute(cls, image, run_token=""):
        return _execute(image, run_token)

    @classmethod
    def validate_inputs(cls, image=None, run_token=None, **kwargs):
        return _validate(image, run_token, **kwargs)

    @classmethod
    def fingerprint_inputs(cls, image=None, run_token=None, **kwargs):
        return _fingerprint(image, run_token, **kwargs)
