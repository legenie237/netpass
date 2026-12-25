# Annule la mise à jour du 25/12 (code seulement : les ventes et les retraits restent)
set -e
S=/root/netpass-avant-distributeurs-2512
tar -xzf $S/app.tgz -C /opt/netpass
systemctl restart netpass; sleep 12
echo "retour OK $(systemctl is-active netpass)"
