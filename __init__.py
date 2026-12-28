"""Image Queue Loader — professional serial image queues for ComfyUI."""

from comfy_api.latest import ComfyExtension

from .node import (
    ImageQueueLoader,
    ImageQueueLoaderOrder,
    ImageQueueLoaderSelect,
    ImageQueueLoaderStudio,
)

__version__ = "1.1.0"


class ImageQueueLoaderExtension(ComfyExtension):
    async def get_node_list(self):
        return [
            ImageQueueLoader,
            ImageQueueLoaderSelect,
            ImageQueueLoaderOrder,
            ImageQueueLoaderStudio,
        ]


async def comfy_entrypoint():
    return ImageQueueLoaderExtension()


WEB_DIRECTORY = "./web"

__all__ = ["comfy_entrypoint", "WEB_DIRECTORY", "__version__"]
