import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from lucent import Handler  # noqa: E402


class handler(Handler):
    pass
