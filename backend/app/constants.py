"""Shared Nmap vocabulary and default conditional enumeration rules."""

from __future__ import annotations

SCAN_TECHNIQUES = {
    "-sS": "TCP SYN stealth",
    "-sT": "TCP connect()",
    "-sU": "UDP scan",
    "-sA": "TCP ACK",
    "-sN": "TCP null",
    "-sF": "TCP FIN",
    "-sX": "TCP Xmas",
    "-sO": "IP protocol scan",
}

HOST_DISCOVERY = {
    "-Pn": "Treat every host as online",
    "-sn": "Ping scan only",
    "-PS": "TCP SYN discovery",
    "-PA": "TCP ACK discovery",
    "-PU": "UDP discovery",
    "-PE": "ICMP echo discovery",
    "--disable-arp-ping": "Disable ARP ping",
}

RAW_REQUIRED_TECHNIQUES = {"-sS", "-sU", "-sA", "-sN", "-sF", "-sX", "-sO"}

NSE_CATEGORIES = [
    "auth",
    "broadcast",
    "brute",
    "default",
    "discovery",
    "dos",
    "exploit",
    "external",
    "fuzzer",
    "intrusive",
    "malware",
    "safe",
    "version",
    "vuln",
]

DEFAULT_RULES = [
    {
        "id": "web-http",
        "label": "HTTP / HTTPS surface",
        "protocol": "tcp",
        "ports": [80, 443, 8080, 8443],
        "scripts": [
            "http-enum",
            "http-headers",
            "http-title",
            "ssl-enum-ciphers",
        ],
        "enabled": True,
        "builtin": True,
    },
    {
        "id": "smb-surface",
        "label": "SMB enumeration",
        "protocol": "tcp",
        "ports": [139, 445],
        "scripts": [
            "smb-enum-shares",
            "smb-enum-users",
            "smb-security-mode",
        ],
        "enabled": True,
        "builtin": True,
    },
    {
        "id": "snmp-surface",
        "label": "SNMP enumeration",
        "protocol": "udp",
        "ports": [161],
        "scripts": ["snmp-info", "snmp-interfaces"],
        "enabled": True,
        "builtin": True,
    },
    {
        "id": "ssh-surface",
        "label": "SSH fingerprint",
        "protocol": "tcp",
        "ports": [22],
        "scripts": ["ssh-auth-methods", "ssh-hostkey"],
        "enabled": False,
        "builtin": True,
    },
]

TIMING_LABELS = {
    0: "Paranoid",
    1: "Sneaky",
    2: "Polite",
    3: "Normal",
    4: "Aggressive",
    5: "Insane",
}
