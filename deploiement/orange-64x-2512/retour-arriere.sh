# Annule la mise à jour « orange-64x » du 25/12 (code seulement, les données ne changent pas)
set -e
S=/root/netpass-avant-orange-64x-2512
cd /opt/netpass/app
tar -xzf $S/code.tgz
rm -rf dist; cp -a $S/dist dist
systemctl restart netpass; sleep 12
echo "retour OK $(systemctl is-active netpass)"
