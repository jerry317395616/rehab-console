"""Verify an independent frontend release and atomically switch its entry page."""
import argparse
from hashlib import file_digest
import json
import os
from pathlib import Path
import re
import shutil
from tempfile import TemporaryDirectory


def verify(package):
    manifest = json.loads((package / "manifest.json").read_text(encoding="utf-8"))
    commit = manifest["source"]["commit"]
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Invalid release commit")
    files = manifest["files"]
    entries = list(package.rglob("*"))
    if any(entry.is_symlink() for entry in entries):
        raise ValueError("A frontend release cannot contain symlinks")
    actual = {entry.relative_to(package).as_posix(): entry for entry in entries if entry.is_file()}
    actual.pop("manifest.json")
    if files.keys() != actual.keys() or "index.html" not in files:
        raise ValueError("Release files differ from the manifest")

    prefix = f"/console-assets/{commit}/"
    if manifest["assetPrefix"] != prefix or not manifest["scripts"] or any(
        not url.startswith(prefix) or url[len(prefix):] not in files
        for url in manifest["scripts"] + manifest["styles"]
    ):
        raise ValueError("Invalid entry asset")

    for name, entry in actual.items():
        with entry.open("rb") as stream:
            if file_digest(stream, "sha256").hexdigest() != files[name]:
                raise ValueError(f"Checksum mismatch for {name}")
    return commit, manifest


def publish(root, package, revision):
    root.mkdir(parents=True, exist_ok=True)
    releases = root / "console-assets"
    releases.mkdir(exist_ok=True)
    with TemporaryDirectory(prefix=".publish-", dir=root) as stage_dir:
        stage = Path(stage_dir)
        if package:
            staged_release = stage / "release"
            shutil.copytree(package, staged_release, symlinks=True)
            revision, manifest = verify(staged_release)
            destination = releases / revision
            try:
                staged_release.rename(destination)
            except OSError:
                if not destination.is_dir() or verify(destination)[1] != manifest:
                    raise
        else:
            if not re.fullmatch(r"[0-9a-f]{40}", revision):
                raise ValueError("Invalid rollback commit")
            destination = releases / revision
            if verify(destination)[0] != revision:
                raise ValueError("Release directory and manifest commits differ")
        next_link = stage / "current"
        next_link.symlink_to(destination.relative_to(root), target_is_directory=True)
        os.replace(next_link, root / "current")
    print(f"Active frontend release {revision}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("/srv/rehab-console"))
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--package", type=Path)
    action.add_argument("--activate", metavar="COMMIT")
    args = parser.parse_args()
    publish(args.root.resolve(), args.package, args.activate)
