"""Translate Nmap XML into NmapForge's normalized host/port/script model."""

from __future__ import annotations

import xml.etree.ElementTree as ET
from copy import deepcopy
from pathlib import Path
from typing import Any


class NmapXmlError(ValueError):
    pass


def _text(node: ET.Element | None, default: str = "") -> str:
    return (node.text or "").strip() if node is not None else default


def _script_elements(script: ET.Element) -> list[dict]:
    """Preserve NSE's nested elem/table structure for rich UI rendering."""
    elements: list[dict] = []
    for child in script:
        if child.tag == "elem":
            elements.append(
                {
                    "type": "elem",
                    "key": child.attrib.get("key", ""),
                    "value": (child.text or "").rstrip("\n"),
                }
            )
        elif child.tag == "table":
            elements.append(
                {
                    "type": "table",
                    "key": child.attrib.get("key", ""),
                    "children": _script_elements(child),
                }
            )
        elif child.tag == "lua":
            elements.append({"type": "elem", "key": "lua", "value": child.text or ""})
    return elements


def _parse_script(node: ET.Element) -> dict:
    return {
        "id": node.attrib.get("id", "unknown"),
        "output": (node.text or "").strip(),
        "elements": _script_elements(node),
    }


def _parse_host(node: ET.Element) -> dict:
    addresses = node.findall("address")
    ipv4 = next((addr for addr in addresses if addr.attrib.get("addrtype") == "ipv4"), None)
    ipv6 = next((addr for addr in addresses if addr.attrib.get("addrtype") == "ipv6"), None)
    mac = next((addr for addr in addresses if addr.attrib.get("addrtype") == "mac"), None)
    status_node = node.find("status")
    hostnames = []
    for hostname in node.findall("./hostnames/hostname"):
        hostnames.append(
            {
                "name": hostname.attrib.get("name", ""),
                "type": hostname.attrib.get("type", ""),
            }
        )
    primary = (
        ipv4.attrib.get("addr")
        if ipv4 is not None
        else ipv6.attrib.get("addr")
        if ipv6 is not None
        else hostnames[0]["name"]
        if hostnames
        else "unknown"
    )

    ports: list[dict] = []
    for port_node in node.findall("./ports/port"):
        state_node = port_node.find("state")
        service_node = port_node.find("service")
        state = state_node.attrib.get("state", "unknown") if state_node is not None else "unknown"
        if state not in {"open", "open|filtered"}:
            continue
        cpes = [
            _text(cpe)
            for cpe in (service_node.findall("cpe") if service_node is not None else [])
            if _text(cpe)
        ]
        scripts = [_parse_script(script) for script in port_node.findall("script")]
        ports.append(
            {
                "protocol": port_node.attrib.get("protocol", "tcp"),
                "port": int(port_node.attrib.get("portid", 0)),
                "state": state,
                "reason": state_node.attrib.get("reason", "") if state_node is not None else "",
                "service": {
                    "name": service_node.attrib.get("name", "") if service_node is not None else "",
                    "product": service_node.attrib.get("product", "") if service_node is not None else "",
                    "version": service_node.attrib.get("version", "") if service_node is not None else "",
                    "extrainfo": service_node.attrib.get("extrainfo", "")
                    if service_node is not None
                    else "",
                    "ostype": service_node.attrib.get("ostype", "")
                    if service_node is not None
                    else "",
                    "devicetype": service_node.attrib.get("devicetype", "")
                    if service_node is not None
                    else "",
                    "tunnel": service_node.attrib.get("tunnel", "") if service_node is not None else "",
                    "method": service_node.attrib.get("method", "") if service_node is not None else "",
                    "conf": int(service_node.attrib.get("conf", 0) or 0)
                    if service_node is not None
                    else 0,
                    "cpes": cpes,
                },
                "scripts": scripts,
            }
        )

    os_matches: list[dict] = []
    for os_match in node.findall("./os/osmatch"):
        classes = []
        for os_class in os_match.findall("osclass"):
            classes.append(
                {
                    "type": os_class.attrib.get("type", ""),
                    "vendor": os_class.attrib.get("vendor", ""),
                    "osfamily": os_class.attrib.get("osfamily", ""),
                    "osgen": os_class.attrib.get("osgen", ""),
                    "accuracy": int(os_class.attrib.get("accuracy", 0) or 0),
                    "cpes": [_text(cpe) for cpe in os_class.findall("cpe")],
                }
            )
        os_matches.append(
            {
                "name": os_match.attrib.get("name", ""),
                "accuracy": int(os_match.attrib.get("accuracy", 0) or 0),
                "classes": classes,
            }
        )

    uptime_node = node.find("uptime")
    times_node = node.find("./times")
    distance_node = node.find("distance")
    host_scripts = [_parse_script(script) for script in node.findall("./hostscript/script")]
    return {
        "host_key": primary,
        "state": status_node.attrib.get("state", "unknown") if status_node is not None else "unknown",
        "status_reason": status_node.attrib.get("reason", "") if status_node is not None else "",
        "ip_address": ipv4.attrib.get("addr") if ipv4 is not None else None,
        "ipv6_address": ipv6.attrib.get("addr") if ipv6 is not None else None,
        "mac_address": mac.attrib.get("addr") if mac is not None else None,
        "mac_vendor": mac.attrib.get("vendor") if mac is not None else None,
        "hostnames": hostnames,
        "os": os_matches,
        "uptime": {
            "seconds": int(uptime_node.attrib.get("seconds", 0) or 0) if uptime_node is not None else None,
            "lastboot": uptime_node.attrib.get("lastboot") if uptime_node is not None else None,
        },
        "latency": round(float(times_node.attrib.get("srtt", 0)) / 1000, 2)
        if times_node is not None and times_node.attrib.get("srtt")
        else None,
        "distance": int(distance_node.attrib.get("value", 0) or 0) if distance_node is not None else None,
        "ports": ports,
        "scripts": host_scripts,
    }


def parse_nmap_xml(xml_text: str | bytes) -> dict[str, Any]:
    if isinstance(xml_text, str):
        xml_text = xml_text.encode("utf-8", errors="replace")
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as exc:
        raise NmapXmlError(f"Invalid Nmap XML: {exc}") from exc
    if root.tag != "nmaprun":
        raise NmapXmlError("The document is not an Nmap XML run.")
    hosts = [_parse_host(node) for node in root.findall("host")]
    live_hosts = [
        host
        for host in hosts
        if host["state"] == "up" or (host["state"] != "down" and host["ports"])
    ]
    open_ports = sum(len(host["ports"]) for host in live_hosts)
    script_count = sum(len(host["scripts"]) for host in live_hosts) + sum(
        len(port["scripts"]) for host in live_hosts for port in host["ports"]
    )
    finished = root.find("./runstats/finished")
    host_stats = root.find("./runstats/hosts")
    started = root.attrib.get("startstr") or root.attrib.get("start")
    finished_at = finished.attrib.get("timestr") if finished is not None else None
    summary = {
        "hosts_up": len(live_hosts),
        "hosts_total": int(host_stats.attrib.get("total", 0) or 0)
        if host_stats is not None
        else len(hosts),
        "open_ports": open_ports,
        "scripts": script_count,
        "os_matches": sum(len(host["os"]) for host in live_hosts),
        "finished_at": finished_at,
        "elapsed": float(finished.attrib.get("elapsed", 0) or 0) if finished is not None else None,
        "exit": finished.attrib.get("exit") if finished is not None else None,
        "started_at": started,
        "args": root.attrib.get("args", ""),
        "version": root.attrib.get("version", ""),
    }
    return {"hosts": live_hosts, "summary": summary, "scaninfo": []}


def parse_nmap_xml_file(path: Path) -> dict[str, Any]:
    try:
        tree = ET.parse(path)
    except (ET.ParseError, OSError) as exc:
        raise NmapXmlError(f"Could not parse Nmap XML: {exc}") from exc
    root = tree.getroot()
    if root.tag != "nmaprun":
        raise NmapXmlError("The document is not an Nmap XML run.")
    return parse_nmap_xml(ET.tostring(root, encoding="utf-8"))


def merge_nmap_xml_documents(documents: list[str | bytes]) -> str:
    """Merge multiple Nmap XML runs into one valid nmaprun document.

    Used for two-stage runs where Stage 2 is executed per host. Hosts and
    top-level metadata are concatenated; the last runstats and finished block
    wins for the combined summary.
    """
    if not documents:
        return ""
    if len(documents) == 1:
        doc = documents[0]
        return doc.decode("utf-8", errors="replace") if isinstance(doc, bytes) else doc
    roots: list[ET.Element] = []
    for doc in documents:
        try:
            roots.append(ET.fromstring(doc))
        except ET.ParseError:
            continue
    if not roots:
        return ""
    if len(roots) == 1:
        return ET.tostring(roots[0], encoding="unicode")
    merged = deepcopy(roots[0])
    for child in list(merged):
        if child.tag in {"runstats"}:
            merged.remove(child)
    for root in roots[1:]:
        for child in root:
            if child.tag != "runstats":
                merged.append(deepcopy(child))
    runstats = roots[-1].find("runstats")
    if runstats is not None:
        merged.append(deepcopy(runstats))
    return ET.tostring(merged, encoding="unicode", xml_declaration=True)
