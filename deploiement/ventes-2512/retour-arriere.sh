# Remet l'écran de vente d'avant la mise à jour du 25/12.
set -e
S=/root/netpass-avant-ventes-2512
cd /opt/netpass/app
[ -e $S/Vendre.tsx ] && [ -d $S/dist ] || { echo "PAS DE SAUVEGARDE : rien change"; exit 1; }
cp $S/Vendre.tsx src/v2/Vendre.tsx; chown netpass:netpass src/v2/Vendre.tsx
rm -rf dist; cp -a $S/dist dist; chown -R netpass:netpass dist
echo "retour OK"
