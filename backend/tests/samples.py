"""Reusable Nmap XML fixtures for tests."""

SAMPLE_XML = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE nmaprun>
<nmaprun scanner="nmap" args="nmap -sV -Pn 10.0.0.5" start="1700000000"
         startstr="Tue Nov 14 22:13:20 2023" version="7.95" xmloutputversion="1.05">
  <host>
    <status state="up" reason="syn-ack"/>
    <address addr="10.0.0.5" addrtype="ipv4"/>
    <address addr="00:11:22:33:44:55" addrtype="mac" vendor="Acme Networks"/>
    <hostnames>
      <hostname name="web.lab" type="PTR"/>
    </hostnames>
    <ports>
      <port protocol="tcp" portid="22">
        <state state="open" reason="syn-ack"/>
        <service name="ssh" product="OpenSSH" version="9.6" extrainfo="Ubuntu"
                 method="probed" conf="10">
          <cpe>cpe:/a:openbsd:openssh:9.6</cpe>
        </service>
        <script id="ssh-hostkey" output="2048 aa:bb:cc:dd:ee:ff (RSA)">
          <elem key="type">ssh-rsa</elem>
        </script>
      </port>
      <port protocol="tcp" portid="80">
        <state state="open" reason="syn-ack"/>
        <service name="http" product="nginx" version="1.25.3" method="probed" conf="10">
          <cpe>cpe:/a:igor_sysoev:nginx:1.25.3</cpe>
        </service>
        <script id="http-title" output="Welcome to the lab">
          <elem key="title">Welcome to the lab</elem>
        </script>
      </port>
      <port protocol="tcp" portid="443">
        <state state="closed" reason="reset"/>
      </port>
    </ports>
    <os>
      <osmatch name="Linux 5.0 - 5.14" accuracy="98">
        <osclass type="general purpose" vendor="Linux" osfamily="Linux" accuracy="98">
          <cpe>cpe:/o:linux:linux_kernel:5</cpe>
        </osclass>
      </osmatch>
    </os>
    <uptime seconds="86400" lastboot="Mon Nov 13 22:13:20 2023"/>
    <distance value="1"/>
    <times srtt="1200" rttvar="500" to="100000"/>
    <hostscript>
      <script id="smb-os-discovery" output="Windows Server 2019">
        <elem key="os">Windows Server 2019</elem>
      </script>
    </hostscript>
  </host>
  <runstats>
    <finished time="1700000010" timestr="Tue Nov 14 22:13:30 2023" elapsed="10.42"
              summary="Nmap done" exit="success"/>
    <hosts up="1" down="0" total="1"/>
  </runstats>
</nmaprun>
"""

