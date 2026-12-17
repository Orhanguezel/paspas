"""Install the Paspas location in one existing TLS virtual host. Run with the role as argv[1]."""
import fcntl
import os
from pathlib import Path
import subprocess
import sys
import tempfile

origin = r"""
location ^~ /paspas-lola {
    allow 178.210.161.181;
    deny all;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host panel.avrasyaotomotiv.net;
    proxy_set_header X-Forwarded-Host panel.avrasyaotomotiv.net;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_pass http://127.0.0.1:3087;
    proxy_buffering off;
}
"""
panel = r"""
location = /_paspas_office_access {
    internal;
    proxy_pass http://paspas_api/api/admin/ajan-ofisi/access;
    proxy_pass_request_body off;
    proxy_set_header Content-Length "";
    proxy_set_header Host $host;
    proxy_set_header Authorization "";
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Forwarded-For $remote_addr;
}
location ^~ /paspas-lola/api/mcp { return 404; }
location ^~ /paspas-lola/api/platform/ { return 404; }
location ^~ /paspas-lola {
    auth_request /_paspas_office_access;
    proxy_set_header Host sunplex.tech;
    proxy_set_header Authorization "";
    proxy_set_header Cookie "lola_platform_session=$cookie_lola_platform_session";
    proxy_set_header X-Forwarded-Proto https;
    proxy_ssl_server_name on;
    proxy_ssl_name sunplex.tech;
    proxy_ssl_verify on;
    proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_pass https://sunplex.tech;
    proxy_hide_header Set-Cookie;
    proxy_buffering off;
    add_header Referrer-Policy same-origin always;
    add_header X-Frame-Options SAMEORIGIN always;
}
"""
def write(path,content,mode):
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as handle:
        handle.write(content.encode())
        os.fchmod(handle.fileno(),mode)
    os.replace(handle.name,path)

role=sys.argv[1]
file,marker,settings={
    'origin':('sunplex-tech-https','    include snippets/lola-tanitio-upstream.conf;',origin),
    'panel':('paspas','    # Paspas ERP Backend API (/api/)',panel),
}[role]
lock=open('/run/lock/paspas-office-nginx.lock','a')
fcntl.flock(lock,fcntl.LOCK_EX)
site=(Path('/etc/nginx/sites-enabled')/file).resolve(strict=True)
snippet=Path('/etc/nginx/snippets')/('paspas-office-'+role+'.conf')
include='    include snippets/'+snippet.name+';'
old=site.read_text()
permissions=site.stat().st_mode & 0o777
if old.count(marker)!=1 or site.stat().st_uid!=0 or snippet.is_symlink():
    sys.exit('Beklenmeyen sunucu yapılandırması')
if snippet.exists() and snippet.read_text()!=settings:
    sys.exit('Önceki yapılandırma farklı')
if include in old:
    if not snippet.exists() or old.count(include)!=1:
        sys.exit('Yarım kurulum')
    subprocess.run(['nginx','-t'],check=True)
    sys.exit(0)
if snippet.exists() or '/paspas-lola' in old:
    sys.exit('Yol zaten kullanımda')
if sys.argv[2]=='kuru':
    print('Hedef uygun', site, role)
    sys.exit(0)
if sys.argv[2]!='uygula':
    sys.exit(2)
try:
    write(snippet,settings,0o644)
    if site.read_text()!=old:
        sys.exit('Yapılandırma değişti')
    write(site,old.replace(marker, marker+'\n'+include),permissions)
    subprocess.run(['nginx','-t'],check=True)
    subprocess.run(['systemctl','reload','nginx'],check=True)
except BaseException:
    if site.read_text()==old.replace(marker,marker+'\n'+include):
        write(site,old,permissions)
    snippet.unlink(missing_ok=True)
    raise
print('Etkin',role)
