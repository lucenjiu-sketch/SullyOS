"""Local, opt-in HTTPS. No public listener or changes to trust stores."""
from datetime import datetime, timedelta, timezone
from ipaddress import IPv4Address, IPv4Interface, IPv4Network
from pathlib import Path
import secrets
import ssl
import subprocess
import tempfile

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

PRIVATE = tuple(map(IPv4Network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))


def detect():
    script = """
    $physical = (Get-NetAdapter -Physical | Where-Object Status -eq Up).ifIndex
    Get-NetIPConfiguration | Where-Object {
        $_.InterfaceIndex -in $physical -and $_.IPv4DefaultGateway
    } | ForEach-Object {
        foreach ($ip in $_.IPv4Address) { "$($ip.IPAddress)/$($ip.PrefixLength)" }
    }
    """
    result = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
                            creationflags=subprocess.CREATE_NO_WINDOW, capture_output=True,
                            check=True, timeout=15)
    choices = [IPv4Interface(s) for s in result.stdout.decode("ascii").split()]
    candidates = [i for i in choices if any(i.network.subnet_of(net) for net in PRIVATE)]
    if len(candidates) != 1:
        raise ValueError("需要一张有默认网关的局域网网卡，请检查网络")
    return candidates[0]


def allowed(peer, interface):
    try:
        return IPv4Address(peer) in interface.network
    except ValueError:
        return False


def certificate(ip, issuer=None):
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, "Sully local chat")])
    signer = issuer[1] if issuer else key
    authority = issuer[0].subject if issuer else name
    now = datetime.now(timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(authority)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(minutes=5)).not_valid_after(now + timedelta(days=7))
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ip)]), critical=False)
            .add_extension(x509.ExtendedKeyUsage([x509.ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
            .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(signer.public_key()), critical=False)
            .sign(signer, hashes.SHA256()))
    pem = cert.public_bytes(serialization.Encoding.PEM)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    with tempfile.TemporaryDirectory(prefix="sully-tls-") as folder:
        path = Path(folder) / "local.pem"
        password = secrets.token_bytes(32).hex().encode()
        path.write_bytes(pem + key.private_bytes(serialization.Encoding.PEM,
                                               serialization.PrivateFormat.PKCS8,
                                               serialization.BestAvailableEncryption(password)))
        ctx.load_cert_chain(path, password=password)
    trusted = issuer[0] if issuer else cert
    return ctx, trusted.fingerprint(hashes.SHA256()), trusted.public_bytes(serialization.Encoding.PEM)


def paired_certificate(ip):
    from identity_store import load_issuer
    return certificate(ip, load_issuer(ip))
