"""One private issuer per Windows user. Only the public certificate goes into Android."""
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path

import win32crypt
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec


def load_issuer(ip, *, create=False, folder=None):
    folder = folder or Path(os.environ["LOCALAPPDATA"]) / "SullyCodexBridge"
    path = folder / "lan-issuer.dpapi"
    if create and not path.exists():
        folder.mkdir(parents=True, exist_ok=True)
        key = ec.generate_private_key(ec.SECP256R1())
        name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, "Sully private LAN issuer")])
        now = datetime.now(timezone.utc)
        cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
                .public_key(key.public_key()).serial_number(x509.random_serial_number())
                .not_valid_before(now - timedelta(minutes=5)).not_valid_after(now + timedelta(days=3650))
                .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
                .add_extension(x509.KeyUsage(False, False, False, False, False, True, True, False, False),
                               critical=True)
                .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
                .sign(key, hashes.SHA256()))
        data = (str(ip).encode() + b"\n" + cert.public_bytes(serialization.Encoding.PEM)
                + key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                    serialization.NoEncryption()))
        protected = win32crypt.CryptProtectData(data, "Sully LAN", None, None, None, 1)
        with path.open("xb") as out:
            out.write(protected)
    _, data = win32crypt.CryptUnprotectData(path.read_bytes(), None, None, None, 1)
    address, bundle = data.split(b"\n", 1)
    if address.decode() != str(ip):
        raise ValueError(f"电脑地址已变化，请恢复配对时的地址 {address.decode()}")
    cert = x509.load_pem_x509_certificate(bundle)
    key = serialization.load_pem_private_key(bundle[bundle.index(b"-----BEGIN PRIVATE KEY"):], None)
    if key.public_key() != cert.public_key() or cert.not_valid_after_utc <= datetime.now(timezone.utc):
        raise ValueError("连接器身份证书无效，需重新配对")
    return cert, key


if __name__ == "__main__":
    from lan import detect
    interface = detect()
    issuer, _ = load_issuer(interface.ip, create=True)
    print(interface.ip)
    print(issuer.public_bytes(serialization.Encoding.PEM).decode("ascii"))
