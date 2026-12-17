"""Install the Paspas location in one existing TLS virtual host. Run with the role as argv[1]."""
import fcntl
import hashlib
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
    proxy_ssl_verify_depth 3;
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

# Only migrate the exact panel configuration installed by the previous release.
PREVIOUS_PANEL_SHA256 = 'd8fbe191768c6424d6d14852de3b62dc6119914d497269b2039e49060e294ef8'


def upgrade_panel(snippet, installed):
    permissions = snippet.stat().st_mode & 0o777
    write(snippet, panel, permissions)
    try:
        subprocess.run(['nginx', '-t'], check=True)
        subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
    except BaseException:
        if snippet.read_bytes() == panel.encode():
            write(snippet, installed.decode(), permissions)
        raise


def install(role, mode):
    file,marker,settings={
        'origin':('sunplex-tech-https','    include snippets/lola-tanitio-upstream.conf;',origin),
        'panel':('paspas','    # Paspas ERP Backend API (/api/)',panel),
    }[role]
    with open('/run/lock/paspas-office-nginx.lock','a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        install_locked(role, mode, file, marker, settings)


def managed_file(path):
    return path.is_file() and path.stat().st_uid == 0


def install_locked(role, mode, file, marker, settings):
    site=(Path('/etc/nginx/sites-enabled')/file).resolve(strict=True)
    snippet=Path('/etc/nginx/snippets')/('paspas-office-'+role+'.conf')
    include='    include snippets/'+snippet.name+';'
    old=site.read_text()
    permissions=site.stat().st_mode & 0o777
    if old.count(marker)!=1 or not managed_file(site) or snippet.is_symlink():
        sys.exit('Beklenmeyen sunucu yapılandırması')
    if include in old:
        if not managed_file(snippet) or old.count(include)!=1:
            sys.exit('Yarım kurulum veya beklenmeyen dosya sahibi')
        installed=snippet.read_bytes()
        if installed==settings.encode():
            subprocess.run(['nginx','-t'],check=True)
            print('Doğrulandı', role, hashlib.sha256(installed).hexdigest())
            return
        if role!='panel' or hashlib.sha256(installed).hexdigest()!=PREVIOUS_PANEL_SHA256:
            sys.exit('Önceki yapılandırma farklı')
        if mode=='kuru':
            print('Panel sertifika zinciri ayarı güncellenecek')
            return
        if mode!='uygula':
            sys.exit('Panel yapılandırması güncel değil')
        if site.read_text()!=old or snippet.read_bytes()!=installed:
            sys.exit('Yapılandırma değişti')
        upgrade_panel(snippet, installed)
        print('Güncellendi', role, hashlib.sha256(settings.encode()).hexdigest())
        return
    if snippet.exists() or '/paspas-lola' in old:
        sys.exit('Yol zaten kullanımda')
    if mode=='kuru':
        print('Hedef uygun', site, role)
        return
    if mode!='uygula':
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


if __name__ == '__main__':
    if len(sys.argv) != 3 or sys.argv[1] not in ('panel', 'origin') or sys.argv[2] not in ('kuru', 'uygula', 'dogrula'):
        sys.exit('route.py panel|origin kuru|uygula|dogrula')
    install(sys.argv[1], sys.argv[2])
