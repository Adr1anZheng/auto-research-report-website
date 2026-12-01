"""Filesystem boundaries for the offline administrator and dispatcher lock."""

import os
import stat

import pytest

from research_workbench.runtime import InstanceLock

pytestmark = pytest.mark.skipif(os.name != "posix", reason="POSIX filesystem protections")


@pytest.mark.parametrize("kind", ["symlink", "hardlink", "directory", "fifo"])
def test_instance_lock_rejects_unsafe_lock_files(tmp_path, kind):
    victim = tmp_path / "victim"
    victim.write_text("preserved")
    victim.chmod(0o640)
    lock = tmp_path / ".instance.lock"
    if kind == "symlink":
        lock.symlink_to(victim)
    elif kind == "hardlink":
        os.link(victim, lock)
    elif kind == "directory":
        lock.mkdir()
    else:
        os.mkfifo(lock)
    with pytest.raises((ValueError, OSError)):
        with InstanceLock(tmp_path):
            pytest.fail("unsafe lock was accepted")
    assert victim.read_text() == "preserved"
    assert stat.S_IMODE(victim.stat().st_mode) == 0o640


@pytest.mark.parametrize("ancestor", [False, True])
def test_instance_lock_rejects_symlink_directories(tmp_path, ancestor):
    real = tmp_path / "real"
    real.mkdir()
    link = tmp_path / "link"
    link.symlink_to(real, target_is_directory=True)
    with pytest.raises((ValueError, OSError)):
        with InstanceLock(link / "child" if ancestor else link):
            pytest.fail("symlink directory was accepted")
    assert list(real.iterdir()) == []


def test_instance_lock_rejects_parent_traversal(tmp_path):
    with pytest.raises(ValueError, match="traversal"):
        InstanceLock(tmp_path / "child" / "..")


@pytest.mark.parametrize("mode", [0o777, 0o1777])
def test_instance_lock_rejects_world_writable_immediate_directory(tmp_path, mode):
    directory = tmp_path / "unsafe"
    directory.mkdir()
    directory.chmod(mode)
    with pytest.raises(ValueError, match="world-writable"):
        with InstanceLock(directory):
            pytest.fail("world-writable directory was accepted")
    assert not (directory / ".instance.lock").exists()


def test_instance_lock_rejects_world_writable_ancestor(tmp_path):
    ancestor = tmp_path / "unsafe"
    ancestor.mkdir()
    ancestor.chmod(0o777)
    directory = ancestor / "private"
    directory.mkdir(mode=0o700)
    with pytest.raises(ValueError, match="ancestor"):
        with InstanceLock(directory):
            pytest.fail("world-writable ancestor was accepted")
    assert not (directory / ".instance.lock").exists()


def test_instance_lock_allows_sticky_ancestor_and_creates_private_directories(tmp_path):
    ancestor = tmp_path / "sticky"
    ancestor.mkdir()
    ancestor.chmod(0o1777)
    directory = ancestor / "private" / "nested"
    with InstanceLock(directory):
        for path in (directory, directory.parent):
            assert stat.S_IMODE(path.stat().st_mode) == 0o700
        assert stat.S_IMODE((directory / ".instance.lock").stat().st_mode) == 0o600
        with pytest.raises(RuntimeError, match="already in use"):
            with InstanceLock(directory):
                pytest.fail("second lock was acquired")
    # Failure to acquire must close its descriptor, and release must permit reuse.
    with InstanceLock(directory):
        pass
