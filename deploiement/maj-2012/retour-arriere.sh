# Retour arrière du code (la base garde le nouveau rangement ; base d'avant : /root/netpass-avant-maj-2012/netpass.db)
set -e
tar -xzf /root/netpass-avant-maj-2012/app.tgz -C /opt/netpass
cd /opt/netpass/app && runuser -u netpass -- npx vite build >/dev/null 2>&1 && systemctl restart netpass && sleep 10 && systemctl is-active netpass
