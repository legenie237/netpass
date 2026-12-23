# Mise à jour Netpass du 23/12 : annonces à tout le réseau (tous les niveaux), jusqu'à 1 500 caractères. Annonces affichées sur l’accueil.
# À lancer après le clone dans /tmp/nprepo.
set -e
R=/tmp/nprepo
A=/opt/netpass/app
cd $A
F="server.ts src/components/AnnouncePanel.tsx src/v2/Shell.tsx"
N=src/v2/AnnoncesRecues.tsx
[ "$(md5sum $F | cut -c1-8 | tr '\n' ' ')" = "da2d98c7 5d3639ce dfb67c38 " ] || { echo "CODE EN LIGNE DIFFERENT : rien change"; md5sum $F; exit 1; }
S=/root/netpass-avant-annonce-2312
[ ! -e $S ] || mv $S $S-$(date +%H%M%S)
mkdir -p $S
chown -R netpass:netpass dist
tar -czf $S/app.tgz --exclude=node_modules --exclude=.data -C /opt/netpass app
node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('.data/netpass.db').exec(\"VACUUM INTO '$S/netpass.db'\")" 2>/dev/null
chmod 600 $S/netpass.db
echo "sauvegarde OK $(du -sh $S | cut -f1)"
for f in $F $N; do cp $R/$f $f; chown netpass:netpass $f; done
runuser -u netpass -- npx vite build > /tmp/npbuild.log 2>&1 || { echo "BUILD RATE, retour"; rm -f $N; tar -xzf $S/app.tgz -C /opt/netpass; exit 1; }
systemctl restart netpass; sleep 12
echo "annonce OK $(systemctl is-active netpass) $(md5sum server.ts | cut -c1-8)"
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
echo "erreurs $(journalctl -u netpass --since '-1min' | grep -ci error)"
