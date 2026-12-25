# Mise à jour Netpass du 25/12 : présentation soignée (daisyUI). Écrans seulement : pas de redémarrage, pas de changement des données.
# « installer.sh verifier » compare seulement, sans rien changer.
set -e
R=$(cd "$(dirname "$0")/../.." && pwd)
P=$R/deploiement/design-2512
cd /opt/netpass/app
md5sum -c --quiet $P/avant.md5 || { echo "CODE EN LIGNE DIFFERENT : rien change"; exit 1; }
echo "code en ligne conforme ($(wc -l < $P/avant.md5) fichiers)"
[ "$1" != verifier ] || exit 0
S=/root/netpass-avant-design-2512
[ ! -e $S ] || mv $S $S-$(date +%H%M%S)
mkdir -p $S; chmod 700 $S
tar -czf $S/src.tgz src package.json package-lock.json
cp -a dist $S/dist
echo "sauvegarde OK"
# daisyUI n'a aucune dépendance : on ajoute seulement son dossier, sans toucher aux autres paquets
T=$(mktemp -d)
(cd $T && npm pack daisyui@5.8.3 --silent > /dev/null)
[ "sha512-$(openssl dgst -sha512 -binary $T/daisyui-5.8.3.tgz | base64 -w0)" = "sha512-BCMsfKOgxxYWt4tYezGkn9VR/4IUqtnPFRSBvBjavI3n8sfk2t0CE1oGk4yQJSsd5x6beT1oGZt/WUvVeEP40g==" ] || { echo "DAISYUI INATTENDU : rien change"; exit 1; }
rm -rf node_modules/daisyui; mkdir node_modules/daisyui
tar -xzf $T/daisyui-5.8.3.tgz -C node_modules/daisyui --strip-components=1
chown -R netpass:netpass node_modules/daisyui; rm -rf $T
retour() { echo "$1, retour"; bash $P/retour-arriere.sh; exit 1; }
mkdir -p src/polices
while read -r _ f; do cp $R/$f $f; chown netpass:netpass $f; done < $P/apres.md5
chown netpass:netpass src/polices
md5sum -c --quiet $P/apres.md5 || retour "COPIE RATEE"
chown -R netpass:netpass dist
runuser -u netpass -- npx vite build > /tmp/npbuild.log 2>&1 || retour "BUILD RATE"
grep -q netpass-sombre dist/assets/*.css || retour "THEME ABSENT"
# les pages déjà ouvertes chez les vendeurs gardent leurs anciens morceaux
cp -an $S/dist/assets/. dist/assets/
echo "design OK $(systemctl is-active netpass)"
C=$(grep -o 'assets/index-[^"]*css' dist/index.html | head -1)
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
curl -s -o /dev/null -w "style %{http_code}\n" https://netpass01.com/$C
echo "erreurs $(journalctl -u netpass --since '-1min' | grep -ci error)"
echo "=== FIN ==="
