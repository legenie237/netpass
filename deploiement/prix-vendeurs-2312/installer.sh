# Mise à jour Netpass du 23/12 soir : les vendeurs fixent de nouveau les prix de leur réseau, commissions de leurs distributeurs remises ; bot : messages reçus pendant une coupure WhatsApp.
# À lancer après le clone dans /tmp/nprepo.
set -e
R=/tmp/nprepo
A=/opt/netpass/app
cd $A
F="server.ts src/types.ts src/v2/Compte.tsx src/v2/Outils.tsx src/v2/PrixReseau.tsx src/v2/Reseau.tsx"
[ "$(md5sum $F | cut -c1-8 | tr '\n' ' ')" = "0954dd37 46354dc8 3bf27d13 5150111e 81a18e92 aa434f6c " ] || { echo "CODE EN LIGNE DIFFERENT : rien change"; md5sum $F; exit 1; }
S=/root/netpass-avant-prix-vendeurs-2312
[ ! -e $S ] || mv $S $S-$(date +%H%M%S)
mkdir -p $S
chown -R netpass:netpass dist
tar -czf $S/app.tgz --exclude=node_modules --exclude=.data -C /opt/netpass app
node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('.data/netpass.db').exec(\"VACUUM INTO '$S/netpass.db'\")" 2>/dev/null
chmod 600 $S/netpass.db
echo "sauvegarde OK $(du -sh $S | cut -f1)"
for f in $F; do cp $R/$f $f; chown netpass:netpass $f; done
runuser -u netpass -- npx vite build > /tmp/npbuild.log 2>&1 || { echo "BUILD RATE, retour"; tar -xzf $S/app.tgz -C /opt/netpass; exit 1; }
systemctl restart netpass; sleep 12
echo "prix-vendeurs OK $(systemctl is-active netpass) $(md5sum server.ts | cut -c1-8)"
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
echo "erreurs $(journalctl -u netpass --since '-1min' | grep -ci error)"
