# Annule la mise à jour « bot-statuts » du 25/12 (code seulement, les données ne changent pas)
set -e
S=/root/netpass-avant-bot-statuts-2512
cd /opt/netpass/app
tar -xzf $S/code.tgz
systemctl restart netpass; sleep 12
echo "retour OK $(systemctl is-active netpass)"
