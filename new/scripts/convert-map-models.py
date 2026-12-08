"""Rebuild the legacy map models with Python 3 and Assimp 5 (assimp-utils)."""

import json
import struct
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[2]
SOURCES = ROOT / "www/models"
OUTPUT = ROOT / "new/public/map3d"
MODELS = {
    **{f"city-{size}": f"cities/beta02_01_{size}" for size in ("xs", "s", "m", "l", "xl")},
    "tree-1": "tt1_10",
    "tree-2": "tt2_9",
}


def read_glb(path):
    data = path.read_bytes()
    json_length = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20 : 20 + json_length]), bytearray(data[28 + json_length :])


def write_glb(path, document, buffer):
    content = json.dumps(document, separators=(",", ":")).encode()
    content += b" " * (-len(content) % 4)
    header = struct.pack("<4sII", b"glTF", 2, 28 + len(content) + len(buffer))
    path.write_bytes(
        header
        + struct.pack("<I4s", len(content), b"JSON")
        + content
        + struct.pack("<I4s", len(buffer), b"BIN\0")
        + buffer
    )


def bounds(accessors):
    return (
        [min(accessor["min"][axis] for accessor in accessors) for axis in range(3)],
        [max(accessor["max"][axis] for accessor in accessors) for axis in range(3)],
    )


def orient_for_map(document, buffer):
    if len(document["meshes"]) != 1:
        raise ValueError("Expected one legacy mesh")
    mesh = document["meshes"][0]
    positions = {primitive["attributes"]["POSITION"] for primitive in mesh["primitives"]}
    normals = {primitive["attributes"]["NORMAL"] for primitive in mesh["primitives"]}
    minimum, maximum = bounds([document["accessors"][index] for index in positions])
    center_x = (minimum[0] + maximum[0]) / 2
    center_y = (minimum[1] + maximum[1]) / 2
    base_z = minimum[2]

    for index in positions | normals:
        accessor = document["accessors"][index]
        view = document["bufferViews"][accessor["bufferView"]]
        offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        stride = view.get("byteStride", 12)
        is_position = index in positions
        for vertex in range(accessor["count"]):
            address = offset + vertex * stride
            x, y, z = struct.unpack_from("<fff", buffer, address)
            if is_position:
                x, y, z = x - center_x, y - center_y, z - base_z
            struct.pack_into("<fff", buffer, address, x, z, -y)

        minimum, maximum = accessor["min"], accessor["max"]
        if is_position:
            accessor["min"] = [minimum[0] - center_x, minimum[2] - base_z, center_y - maximum[1]]
            accessor["max"] = [maximum[0] - center_x, maximum[2] - base_z, center_y - minimum[1]]
        else:
            accessor["min"] = [minimum[0], minimum[2], -maximum[1]]
            accessor["max"] = [maximum[0], maximum[2], -minimum[1]]

    # The legacy map places the raw mesh and ignores Blender's object transform.
    document["nodes"] = [{"mesh": 0, "name": mesh["name"]}]
    document["scenes"] = [{"nodes": [0]}]
    document["scene"] = 0

    # Assimp declares some extensions even when it did not emit them.
    document["extensionsUsed"] = sorted({
        extension
        for material in document["materials"]
        for extension in material.get("extensions", {})
    })


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as directory:
        intermediate = Path(directory) / "model.glb"
        for name, source in MODELS.items():
            subprocess.run(
                ["assimp", "export", str(SOURCES / f"{source}.dae"), str(intermediate), "-fglb2"],
                check=True,
                stdout=subprocess.DEVNULL,
            )
            document, buffer = read_glb(intermediate)
            orient_for_map(document, buffer)
            write_glb(OUTPUT / f"{name}.glb", document, buffer)


if __name__ == "__main__":
    main()
