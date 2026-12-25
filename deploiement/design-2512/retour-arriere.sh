# Remet la présentation d'avant le 25/12 (design).
set -e
S=/root/netpass-avant-design-2512
cd /opt/netpass/app
[ -e $S/src.tgz ] && [ -d $S/dist ] || { echo "PAS DE SAUVEGARDE : rien change"; exit 1; }
tar -xzf $S/src.tgz; rm -rf src/polices
rm -rf dist; cp -a $S/dist dist; chown -R netpass:netpass dist
echo "retour OK"
