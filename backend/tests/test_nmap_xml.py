"""Nmap XML parsing and multi-document merging."""

from __future__ import annotations

import pytest

from app.services.nmap_xml import (
    NmapXmlError,
    merge_nmap_xml_documents,
    parse_nmap_xml,
)

from samples import SAMPLE_XML


def test_parse_hosts_ports_services_and_scripts(sample_xml: str) -> None:
    parsed = parse_nmap_xml(sample_xml)
    assert parsed["summary"]["hosts_up"] == 1
    assert parsed["summary"]["open_ports"] == 2
    assert parsed["summary"]["scripts"] == 3
    assert parsed["summary"]["os_matches"] == 1
    assert parsed["summary"]["elapsed"] == 10.42
    assert parsed["summary"]["exit"] == "success"
    assert parsed["summary"]["version"] == "7.95"

    host = parsed["hosts"][0]
    assert host["host_key"] == "10.0.0.5"
    assert host["state"] == "up"
    assert host["ip_address"] == "10.0.0.5"
    assert host["mac_vendor"] == "Acme Networks"
    assert host["hostnames"] == [{"name": "web.lab", "type": "PTR"}]
    assert host["latency"] == 1.2
    assert host["uptime"]["seconds"] == 86400
    assert host["os"][0]["accuracy"] == 98
    assert host["os"][0]["classes"][0]["cpes"] == ["cpe:/o:linux:linux_kernel:5"]

    # Closed ports are omitted from results.
    assert [port["port"] for port in host["ports"]] == [22, 80]
    ssh = host["ports"][0]
    assert ssh["protocol"] == "tcp"
    assert ssh["state"] == "open"
    assert ssh["service"]["name"] == "ssh"
    assert ssh["service"]["product"] == "OpenSSH"
    assert ssh["service"]["version"] == "9.6"
    assert ssh["service"]["cpes"] == ["cpe:/a:openbsd:openssh:9.6"]
    assert ssh["scripts"][0]["id"] == "ssh-hostkey"
    assert ssh["scripts"][0]["elements"] == [{"type": "elem", "key": "type", "value": "ssh-rsa"}]

    assert host["scripts"][0]["id"] == "smb-os-discovery"
    assert host["scripts"][0]["elements"] == [
        {"type": "elem", "key": "os", "value": "Windows Server 2019"}
    ]


def test_parse_nested_script_tables() -> None:
    xml = """<nmaprun><host><status state="up"/><address addr="10.0.0.9" addrtype="ipv4"/>
    <ports><port protocol="tcp" portid="80"><state state="open"/>
    <script id="http-enum" output="ok">
      <table key="paths">
        <elem key="path">/admin</elem>
        <table key="nested"><elem key="code">200</elem></table>
      </table>
    </script></port></ports></host></nmaprun>"""
    parsed = parse_nmap_xml(xml)
    script = parsed["hosts"][0]["ports"][0]["scripts"][0]
    assert script["elements"][0]["type"] == "table"
    assert script["elements"][0]["key"] == "paths"
    assert script["elements"][0]["children"][0]["value"] == "/admin"
    nested = script["elements"][0]["children"][1]
    assert nested["type"] == "table"
    assert nested["children"][0]["key"] == "code"


def test_parse_rejects_invalid_xml() -> None:
    with pytest.raises(NmapXmlError):
        parse_nmap_xml("<nmaprun><host>")
    with pytest.raises(NmapXmlError):
        parse_nmap_xml("<root/>")


def test_merge_two_runs_into_one_document() -> None:
    first = """<nmaprun scanner="nmap" version="7.95">
      <host><status state="up"/><address addr="10.0.0.1" addrtype="ipv4"/>
      <ports><port protocol="tcp" portid="22"><state state="open"/></port></ports></host>
      <runstats><finished time="1" elapsed="1" exit="success"/><hosts up="1" total="1"/></runstats>
    </nmaprun>"""
    second = """<nmaprun scanner="nmap" version="7.95">
      <host><status state="up"/><address addr="10.0.0.2" addrtype="ipv4"/>
      <ports><port protocol="tcp" portid="80"><state state="open"/></port></ports></host>
      <runstats><finished time="2" elapsed="2" exit="success"/><hosts up="1" total="1"/></runstats>
    </nmaprun>"""
    merged = merge_nmap_xml_documents([first, second])
    assert merged.startswith("<?xml")
    parsed = parse_nmap_xml(merged)
    assert [host["host_key"] for host in parsed["hosts"]] == ["10.0.0.1", "10.0.0.2"]
    assert parsed["summary"]["open_ports"] == 2
    assert parsed["summary"]["elapsed"] == 2.0
    assert merged.count("<runstats>") == 1


def test_merge_single_and_empty_documents() -> None:
    assert merge_nmap_xml_documents([SAMPLE_XML]) == SAMPLE_XML
    assert merge_nmap_xml_documents([]) == ""
    assert merge_nmap_xml_documents(["<broken>", "<nmaprun/>"]) == "<nmaprun />"
