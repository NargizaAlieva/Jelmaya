import os
from contextlib import contextmanager

if os.name == "nt":
    import msvcrt

    def acquire(handle):
        msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
else:
    import fcntl

    def acquire(handle):
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)


class Busy(RuntimeError):
    pass


@contextmanager
def exclusive(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "ab") as handle:
        handle.seek(0)
        try:
            acquire(handle)
        except OSError:
            raise Busy("Обновление уже идёт в другом процессе") from None
        yield
