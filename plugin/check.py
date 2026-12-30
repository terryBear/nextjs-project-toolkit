"""Compare downloads with CLI output and check each lockfile without running package scripts."""
from itertools import product
from pathlib import Path
from subprocess import check_output, run
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import sys

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "dist/nextjs-project-toolkit.zip"


def check(tmp):
    with ZipFile(ARCHIVE) as package:
        package.extractall(tmp / "plugin")
    exporter = [sys.executable, str(tmp / "plugin/skills/setup-project/scripts/starter.py")]
    kit = tmp / "kit.zip"
    check_output([*exporter, "--toolkit", "--output", kit])
    with ZipFile(kit) as cli:
        assert cli.getinfo("nextjs-project-toolkit/bin/setup-project.mjs").external_attr >> 16 == 0o100755
        cli.extractall(tmp)
    checkout = tmp / "nextjs-project-toolkit"
    check_output(["cargo", "build", "--locked", "--release", "--offline"], cwd=checkout)
    portable = checkout / "target/release/setup-project"
    original = ROOT / "target/release/setup-project"
    blocked = tmp / "existing.zip"
    blocked.write_bytes(b"existing contents")
    args = ["--layout", "next", "--db", "none"]
    for extra in (["--output", blocked], ["--name", "../other", "--output", tmp / "unsafe.zip"]):
        assert run([*exporter, *args, *extra], capture_output=True).returncode != 0
    assert blocked.read_bytes() == b"existing contents" and not (tmp / "unsafe.zip").exists()
    locks = {}
    count = 0
    for layout, db, deploy, backend in product(
        ["next", "turbo"], ["none", "postgres", "mongo", "supabase"],
        ["none", "vercel", "docker", "railway", "cloud-run"], ["none", "python"],
    ):
        name = f"garden-{layout}-{db}-{deploy}-{backend}"
        args = ["--layout", layout, "--db", db, "--deploy", deploy, "--name", name, "--backend", backend]
        folder = tmp / name
        folder.mkdir()
        out = tmp / (name + ".zip")
        check_output([*exporter, *args, "--output", out])
        check_output([original, *args, "--no-install", "--apply"], cwd=folder)
        expected = {
            path.relative_to(tmp).as_posix(): path.read_bytes()
            for path in folder.rglob("*")
            if path.is_file() and ".git" not in path.relative_to(folder).parts
        }
        with ZipFile(out) as project:
            lock_path = name + "/pnpm-lock.yaml"
            assert lock_path in project.namelist(), f"Missing Docker and CI lockfile in {name}"
            lock = project.read(lock_path)
            assert locks.setdefault((layout, db), lock) == lock, name
            assert set(project.namelist()) == set(expected) | {lock_path}, name
            for path, content in expected.items():
                assert project.read(path) == content, path
            assert project.getinfo(name + "/.husky/pre-commit").external_attr >> 16 == 0o100755
            if deploy == "none":
                project.extractall(tmp / "download")
                checkout = tmp / "download" / name
                if backend == "none":
                    check_output(["pnpm", "install", "--frozen-lockfile", "--ignore-scripts",
                                  "--lockfile-only", "--offline"], cwd=checkout)
                else:
                    check_output([sys.executable, "-B", "-m", "unittest", "discover",
                                  "-s", "services/backend"], cwd=checkout)
                result = check_output([portable, "audit"], cwd=checkout)
                assert b"No changes" in result, name
        count += 1
    assert len(locks) == 8
    print(f"{count} starters match the CLI plus a frozen lockfile. All 16 default audits are clean.")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="next-plugin-") as path:
        check(Path(path))
