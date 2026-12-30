"""Export a fresh project or the portable CLI. Requires only the Python standard library."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

RESOURCES = Path(__file__).resolve().parents[1] / "references"


def digest(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def project(name, layout, db, deploy, backend="none"):
    catalog = "projects-python.json" if backend == "python" else "projects.json"
    data = json.loads((RESOURCES / catalog).read_text(encoding="utf-8"))
    profile = data["profiles"][f"{layout}/{db}/{deploy}"]
    files = {path: data["contents"][index] for path, index in profile.items()}
    lock = RESOURCES / "locks" / f"{layout}-{db}.yaml"
    files["pnpm-lock.yaml"] = lock.read_text(encoding="utf-8")
    state = json.loads(files[".project-toolkit.json"])
    original = state["name"]
    files["package.json"] = files["package.json"].replace(
        f'"name": "{original}"', f'"name": "{name}"', 1
    )
    state["name"] = name
    if db == "supabase":
        config = "supabase/config.toml"
        files[config] = files[config].replace(
            "toolkit-" + digest(original)[:12], "toolkit-" + digest(name)[:12]
        )
        state["files"][config] = digest(files[config])
    files[".project-toolkit.json"] = json.dumps(state, indent=2, ensure_ascii=False) + "\n"
    for path, expected in state["files"].items():
        if digest(files[path]) != expected:
            raise ValueError(f"Template checksum failed for {path}")
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", default="my-app")
    parser.add_argument("--layout", choices=["next", "turbo"])
    parser.add_argument("--db", choices=["none", "postgres", "supabase", "mongo"])
    parser.add_argument("--backend", choices=["none", "python"], default="none")
    parser.add_argument("--deploy", choices=["none", "vercel", "docker", "railway", "cloud-run"], default="none")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--toolkit", action="store_true", help="Export the CLI and templates")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", args.name) or len(args.name) > 128:
        parser.error("Choose a short lowercase name with letters, digits and single hyphens.")
    if args.output.suffix.lower() != ".zip":
        parser.error("Use a new output file ending in .zip")
    if args.toolkit:
        if args.layout or args.db or args.deploy != "none" or args.backend != "none":
            parser.error("Choose either a project or the toolkit.")
        name = "nextjs-project-toolkit"
        files = json.loads((RESOURCES / "toolkit.json").read_text(encoding="utf-8"))
    else:
        if not args.layout or not args.db:
            parser.error("Choose --layout and --db")
        name = args.name
        files = project(name, args.layout, args.db, args.deploy, args.backend)

    for path in files:
        parts = PurePosixPath(path).parts
        if not parts or path.startswith("/") or "\\" in path or ":" in path or ".." in parts or ".git" in parts:
            raise ValueError("Unsafe archive path")
    with ZipFile(args.output, "x") as archive:
        for path, text in sorted(files.items()):
            entry = ZipInfo(name + "/" + path)
            entry.create_system = 3
            executable = path.startswith((".husky/", "bin/"))
            entry.external_attr = (0o100755 if executable else 0o100644) << 16
            archive.writestr(entry, text.encode("utf-8"), compress_type=ZIP_DEFLATED)
    with ZipFile(args.output) as archive:
        if archive.testzip() is not None or len(archive.namelist()) != len(files):
            raise ValueError("ZIP verification failed")
    print(f"{args.output} contains {len(files)} files under {name}/")


if __name__ == "__main__":
    main()
