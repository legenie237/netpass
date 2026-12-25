# Mise à jour Netpass du 25/12 : écran de vente (refus affiché tout de suite, suivi repris après fermeture, aide à la validation).
# Écran seulement : pas de redémarrage, pas de changement des données.
set -e
R=$(cd "$(dirname "$0")/../.." && pwd)
cd /opt/netpass/app
F=src/v2/Vendre.tsx
[ "$(md5sum $F | cut -c1-8)" = "7f011669" ] || { echo "CODE EN LIGNE DIFFERENT : rien change"; md5sum $F; exit 1; }
S=/root/netpass-avant-ventes-2512
[ ! -e $S ] || mv $S $S-$(date +%H%M%S)
mkdir -p $S; chmod 700 $S
cp $F $S/Vendre.tsx; cp -a dist $S/dist
echo "sauvegarde OK"
chown -R netpass:netpass dist
cp $R/$F $F; chown netpass:netpass $F
runuser -u netpass -- npx vite build > /tmp/npbuild.log 2>&1 || { echo "BUILD RATE, retour"; cp $S/Vendre.tsx $F; rm -rf dist; cp -a $S/dist dist; exit 1; }
echo "ventes OK $(systemctl is-active netpass) $(md5sum $F | cut -c1-8)"
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
echo "ecran en ligne : $(grep -l np_vente_en_cours dist/assets/*.js | wc -l) fichier"
echo "=== FIN ==="
