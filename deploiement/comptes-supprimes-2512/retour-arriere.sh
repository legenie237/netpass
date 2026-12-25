# Annule la mise à jour « comptes supprimés » du 25/12 (code seulement)
set -e
cd /opt/netpass/app
cp -p /root/netpass-avant-comptes-supprimes-2512/server.ts server.ts
systemctl restart netpass; sleep 12
echo "retour OK $(systemctl is-active netpass)"
