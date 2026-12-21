# Retour à la version du 20/12 (code + base d'avant le 21/12)
set -e
S=/root/netpass-avant-sous-distrib-2112
systemctl stop netpass
tar -xzf $S/app.tgz -C /opt/netpass
cp $S/netpass.db /opt/netpass/app/.data/netpass.db; rm -f /opt/netpass/app/.data/netpass.db-wal /opt/netpass/app/.data/netpass.db-shm
chown netpass:netpass /opt/netpass/app/.data/netpass.db; chmod 600 /opt/netpass/app/.data/netpass.db
systemctl start netpass; sleep 10
echo "retour OK $(systemctl is-active netpass)"
