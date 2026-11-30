"""Build a clean, standalone execution wheel with an immutable release receipt."""

import argparse
import hashlib
import json
import stat
import subprocess
import tomllib
import zipfile
from pathlib import Path, PurePosixPath


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[2]
    output = args.output
    if (
        not output.is_absolute()
        or output.exists()
        or output.is_relative_to(repo)
        or repo.is_relative_to(output)
        or any(p.is_symlink() for p in [output, *output.parents])
    ):
        parser.error("new explicit artifact directory outside the checkout required")
    commit = subprocess.check_output(
        ["git", "-C", str(repo), "rev-parse", "HEAD"], text=True
    ).strip()
    if subprocess.check_output(
        ["git", "-C", str(repo), "status", "--porcelain"], text=True
    ).strip():
        parser.error("reviewed clean source required")
    output.mkdir(mode=0o750, parents=True)
    subprocess.run(
        ["uv", "build", "--wheel", "--out-dir", str(output)], cwd=repo / "engine", check=True
    )
    wheels = list(output.glob("*.whl"))
    if len(wheels) != 1:
        raise ValueError("exactly one engine wheel required")
    wheel = wheels[0]
    with zipfile.ZipFile(wheel) as archive:
        for item in archive.infolist():
            path = PurePosixPath(item.filename)
            if (
                path.is_absolute()
                or ".." in path.parts
                or stat.S_ISLNK(item.external_attr >> 16)
                or path.suffix.lower()
                in {".sqlite", ".sqlite3", ".db", ".pem", ".key", ".env", ".pyc"}
                or any(
                    part in {"__pycache__", "state", "revocations", ".venv"} for part in path.parts
                )
            ):
                raise ValueError("runtime/private data cannot be in an engine wheel")
        if any(
            name.startswith(("research_workbench/", "sage_vllm_daily/"))
            for name in archive.namelist()
        ):
            raise ValueError("engine wheel must not bundle website accounts or the daily program")
        producer_lock = json.loads(archive.read("research_execution/producer-lock.json"))
        for source in sorted((repo / "engine/src").rglob("*")):
            if source.is_file() and (source.suffix == ".py" or source.name == "producer-lock.json"):
                member = source.relative_to(repo / "engine/src").as_posix()
                if archive.read(member) != source.read_bytes():
                    raise ValueError("engine wheel differs from reviewed source")
    project = tomllib.loads((repo / "engine/pyproject.toml").read_text())["project"]
    modules = {
        str(path.relative_to(repo)): sha(path)
        for path in sorted((repo / "engine/src").rglob("*.py"))
    }
    receipt = {
        "format": "research-workbench-engine-v1",
        "sourceCommit": commit,
        "package": project["name"],
        "requiresPython": project["requires-python"],
        "dependencies": project["dependencies"],
        "producerDependency": project["optional-dependencies"]["producer"],
        "internalProtocolVersion": 1,
        "role": "website-owned-private-execution",
        "producer": producer_lock,
        "provenance": json.loads((repo / "engine/provenance.json").read_text()),
        "dailyProgramBundled": False,
        "wheel": wheel.name,
        "wheelSha256": sha(wheel),
        "modules": modules,
    }
    receipt_file = output / "workbench-engine-release.json"
    with receipt_file.open("x") as stream:
        json.dump(receipt, stream, indent=2)
        stream.write("\n")
    print(
        json.dumps(
            {
                "wheel": str(wheel),
                "receipt": str(receipt_file),
                "sourceCommit": commit,
                "wheelSha256": receipt["wheelSha256"],
            }
        )
    )


if __name__ == "__main__":
    main()
