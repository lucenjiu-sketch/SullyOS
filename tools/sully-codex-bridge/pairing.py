"""Windows user-bound LAN bearer token. Keep separate from TLS and preferences."""
import os
from pathlib import Path
import re
import secrets
import tempfile

import win32crypt


class PairingError(Exception):
    pass


def key_path():
    return Path(os.environ["LOCALAPPDATA"]) / "SullyCodexBridge" / "lan-pairing.dpapi"


def _decode(blob):
    _, raw = win32crypt.CryptUnprotectData(blob, None, None, None, 1)
    if not re.fullmatch(rb"sk-sully-[A-Za-z0-9_-]{43}", raw):
        raise ValueError("Invalid pairing data")
    return raw.decode("ascii")


def pairing_key(*, reset=False, path=None):
    path = path or key_path()
    try:
        if not reset:
            try:
                return _decode(path.read_bytes())
            except FileNotFoundError:
                pass
        path.parent.mkdir(parents=True, exist_ok=True)
        token = "sk-sully-" + secrets.token_urlsafe(32)
        blob = win32crypt.CryptProtectData(token.encode("ascii"), "Sully LAN pairing",
                                          None, None, None, 1)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
            tmp = Path(out.name)
        try:
            tmp.write_bytes(blob)
            if _decode(tmp.read_bytes()) != token:
                raise ValueError("Pairing check failed")
            if reset:
                tmp.replace(path)
            else:
                # Windows rename refuses to overwrite another starter's key.
                try:
                    tmp.rename(path)
                except FileExistsError:
                    return _decode(path.read_bytes())
            return token
        finally:
            tmp.unlink(missing_ok=True)
    except Exception as exc:
        raise PairingError("无法读写配对密钥。请检查 Windows 账户和目录权限，或手动重置密钥。") from exc
